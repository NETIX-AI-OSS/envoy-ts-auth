import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  Auth,
  type AuthConfig,
  guardTokenRefresh,
  HOST_SESSION_ACCESS_KEY,
  readClaims,
  tokenExpiresSoon,
} from "../index";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: {} }));

const NOW = 1_800_000_000;
const b64url = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, "");
const jwt = (claims: object) => `${b64url({ alg: "HS256" })}.${b64url(claims)}.signature`;
const nowSeconds = () => Math.floor(Date.now() / 1000);
const validJwt = (sub: string) => jwt({ sub, iat: nowSeconds(), exp: nowSeconds() + 3600 });
const expiredJwt = () => jwt({ exp: nowSeconds() - 300 });
const AUTH_URL = "https://auth.test";

describe("readClaims", () => {
  it("reads every claim of a JWT", () => {
    expect(readClaims(jwt({ user_id: 7, organization_id: 3 }))).toEqual({
      user_id: 7,
      organization_id: 3,
    });
  });

  it("returns null where atob is missing, which leaves expiry to the server", () => {
    const expired = expiredJwt();
    vi.stubGlobal("atob", undefined);
    try {
      expect(readClaims(expired)).toBeNull();
      expect(tokenExpiresSoon(expired)).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("tokenExpiresSoon", () => {
  it("flags a token past exp or inside the 60 s margin", () => {
    expect(tokenExpiresSoon(jwt({ iat: NOW - 600, exp: NOW - 1 }), NOW * 1000)).toBe(true);
    expect(tokenExpiresSoon(jwt({ iat: NOW - 600, exp: NOW + 30 }), NOW * 1000)).toBe(true);
    expect(tokenExpiresSoon(jwt({ iat: NOW - 600, exp: NOW + 600 }), NOW * 1000)).toBe(false);
  });

  it("caps the margin at half the lifetime, so a short token is not refreshed forever", () => {
    expect(tokenExpiresSoon(jwt({ iat: NOW - 20, exp: NOW + 40 }), NOW * 1000)).toBe(false);
    expect(tokenExpiresSoon(jwt({ iat: NOW - 40, exp: NOW + 20 }), NOW * 1000)).toBe(true);
  });

  it("treats an expired token as expired when its iat is after its exp", () => {
    expect(tokenExpiresSoon(jwt({ iat: NOW + 100, exp: NOW - 10 }), NOW * 1000)).toBe(true);
  });

  it("leaves tokens without a readable exp to the server", () => {
    expect(tokenExpiresSoon("opaque-token")).toBe(false);
    expect(tokenExpiresSoon("a.%%%.c")).toBe(false);
    expect(tokenExpiresSoon(jwt({ sub: 1 }))).toBe(false);
    expect(tokenExpiresSoon(`a.${btoa('"text"')}.c`)).toBe(false);
  });
});

describe("guardTokenRefresh", () => {
  // Like Auth: getToken verifies the stored token or mints one, reviveToken drops the old token first.
  const fake = (saved: string | null, revived: unknown = "revived") => {
    const store = { token: saved, refresh: true };
    const source = {
      getToken: vi.fn<() => Promise<string | null>>(async () => (store.token ??= "minted")),
      getKeyValue: vi.fn(() => Promise.resolve(store.token)),
      isKeyPresent: vi.fn(() => Promise.resolve(store.refresh)),
      reviveToken: vi.fn(() => {
        store.token = typeof revived === "string" ? revived : null;
        return Promise.resolve(revived);
      }),
    };
    const { getToken, reviveToken } = source;
    guardTokenRefresh(source);
    return { source, store, getToken, reviveToken };
  };

  it("shares one lookup between concurrent callers and starts a new one afterwards", async () => {
    const saved = validJwt("a");
    const { source, getToken } = fake(saved);
    const tokens = await Promise.all(Array.from({ length: 19 }, () => source.getToken()));
    expect(tokens).toEqual(Array.from({ length: 19 }, () => saved));
    expect(getToken).toHaveBeenCalledTimes(1);
    await source.getToken();
    expect(getToken).toHaveBeenCalledTimes(2);
  });

  it("refreshes an expired token without verifying it", async () => {
    const { source, getToken, reviveToken } = fake(expiredJwt());
    await expect(source.getToken()).resolves.toBe("revived");
    expect(reviveToken).toHaveBeenCalledTimes(1);
    expect(getToken).not.toHaveBeenCalled();
  });

  it("resolves null when the refresh fails, like the library, without a second attempt", async () => {
    const { source, reviveToken } = fake(expiredJwt(), { status: 503 });
    await expect(source.getToken()).resolves.toBeNull();
    expect(reviveToken).toHaveBeenCalledTimes(1);
  });

  it("leaves an expiring token with no refresh token to the library", async () => {
    const saved = expiredJwt();
    const { source, store, getToken, reviveToken } = fake(saved);
    store.refresh = false;
    await expect(source.getToken()).resolves.toBe(saved);
    expect(getToken).toHaveBeenCalledTimes(1);
    expect(reviveToken).not.toHaveBeenCalled();
  });

  it("leaves a missing token to the library, and clears a failed lookup", async () => {
    const { source, getToken } = fake(null);
    getToken.mockRejectedValueOnce(new Error("boom"));
    await expect(source.getToken()).rejects.toThrow("boom");
    await expect(source.getToken()).resolves.toBe("minted");
  });

  it("corrects for a browser clock two hours ahead after one refresh", async () => {
    const server = nowSeconds() - 7200;
    const fresh = jwt({ iat: server, exp: server + 3600 });
    const { source, getToken, reviveToken } = fake(
      jwt({ iat: server - 600, exp: server + 3000 }),
      fresh,
    );
    await expect(source.getToken()).resolves.toBe(fresh);
    await expect(source.getToken()).resolves.toBe(fresh);
    expect(reviveToken).toHaveBeenCalledTimes(1);
    expect(getToken).toHaveBeenCalledTimes(1);
  });

  it("stops judging exp when even a fresh token reads as expiring here", async () => {
    const fresh = jwt({ exp: nowSeconds() - 7200 });
    const { source, getToken, reviveToken } = fake(jwt({ exp: nowSeconds() - 9000 }), fresh);
    await source.getToken();
    await source.getToken();
    await source.getToken();
    expect(reviveToken).toHaveBeenCalledTimes(1);
    expect(getToken).toHaveBeenCalledTimes(2);
  });

  it("gives up with null when the stored token changes during both lookups", async () => {
    const { source, store, getToken } = fake("first");
    let switches = 0;
    getToken.mockImplementation(async () => {
      const token = store.token;
      store.token = `switched-${++switches}`;
      return token;
    });
    await expect(source.getToken()).resolves.toBeNull();
    expect(getToken).toHaveBeenCalledTimes(2);
  });
});

describe("guardTokenRefresh with Auth", () => {
  const VERIFY = "/auth/token/verify/";
  const REFRESH = "/auth/token/refresh/";
  const SESSION = "/auth/session/token/";
  const respond = vi.fn<(path: string) => Response | Promise<Response>>();
  const fetchMock = vi.fn((url: string, _init?: RequestInit) =>
    Promise.resolve(respond(url.replace(AUTH_URL, ""))),
  );
  const calls = () => fetchMock.mock.calls.map(([url]) => url.replace(AUTH_URL, ""));
  const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status });
  const onLogout = vi.fn();

  const initAuth = (overrides: Partial<AuthConfig> = {}) => {
    Auth.initialize({
      COOKIE_TOKEN_TTL: "300",
      COOKIE_REFRESH_TTL: "86400",
      COOKIE_SECURE: false,
      COOKIE_DOMAIN: "localhost",
      BASE_DOMAIN: "localhost",
      CURRENT_APP_DOMAIN: "localhost",
      LOGIN_PAGE_URL: `${AUTH_URL}/login`,
      AUTH_BASE_URL: AUTH_URL,
      LAUNCHPAD_PAGE_URL: "https://localhost",
      REFRESH_ENDPOINT: REFRESH,
      VERIFY_ENDPOINT: VERIFY,
      TOKEN_ENDPOINT: "/auth/token/",
      ON_LOGOUT: onLogout,
      ...overrides,
    });
    return Auth.getInstance();
  };
  const setCookie = (key: string, value: string) => {
    document.cookie = `${key}=${value}; path=/; domain=localhost`;
  };
  const deleteCookie = (key: string) => {
    document.cookie = `${key}=; path=/; domain=localhost; max-age=0`;
  };
  // Holds the first verify response until released, with the caller already waiting for it.
  const holdFirstVerify = () => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    respond.mockImplementationOnce(async () => {
      await held;
      return json({});
    });
    return release;
  };

  beforeEach(() => {
    fetchMock.mockClear();
    onLogout.mockClear();
    respond.mockReset();
    respond.mockImplementation((path) => {
      if (path === REFRESH || path === SESSION) return json({ access: validJwt("fresh") });
      return json({}, path === VERIFY ? 401 : 200);
    });
    Auth.reset();
    vi.stubGlobal("fetch", fetchMock);
    setCookie("token", expiredJwt());
    setCookie("refresh", "refresh-credential");
  });

  afterEach(() => {
    deleteCookie("token");
    deleteCookie("refresh");
    localStorage.clear();
    vi.unstubAllGlobals();
    Auth.reset();
  });

  it("without the guard, every concurrent caller verifies the expired token (401) and refreshes", async () => {
    const auth = initAuth();
    await Promise.all(Array.from({ length: 5 }, () => auth.getToken()));
    expect(calls().filter((path) => path === VERIFY)).toHaveLength(5);
    expect(calls().filter((path) => path === REFRESH)).toHaveLength(5);
  });

  it("with the guard, a page full of callers sends one refresh and no verify", async () => {
    const auth = initAuth();
    guardTokenRefresh(auth);
    const tokens = await Promise.all([
      ...Array.from({ length: 18 }, () => auth.getToken()),
      auth.getUser(),
    ]);
    expect(calls().filter((path) => path.startsWith("/auth/token/"))).toEqual([REFRESH]);
    const stored = await auth.getKeyValue("token");
    expect(stored).toEqual(expect.any(String));
    expect(new Set(tokens.slice(0, 18))).toEqual(new Set([stored]));
    expect(await auth.getKeyValue("refresh")).toBe("refresh-credential");
  });

  it("does not hand out the old token when the session is cleared during a lookup", async () => {
    setCookie("token", validJwt("old"));
    const release = holdFirstVerify();
    const auth = initAuth();
    guardTokenRefresh(auth);

    const lookups = [auth.getToken(), auth.getToken()];
    await vi.waitFor(() => expect(calls()).toEqual([VERIFY]));
    await auth.clearCookies();
    release();

    expect(await Promise.all(lookups)).toEqual([null, null]);
    expect(calls()).toEqual([VERIFY]);
    expect(await auth.getKeyValue("token")).toBeNull();
    expect(await auth.getKeyValue("refresh")).toBeNull();
  });

  it("returns the new token when another account signs in during a lookup", async () => {
    const next = validJwt("next");
    setCookie("token", validJwt("old"));
    const release = holdFirstVerify();
    respond.mockImplementationOnce(() => json({}));
    const auth = initAuth();
    guardTokenRefresh(auth);

    const lookups = [auth.getToken(), auth.getToken()];
    await vi.waitFor(() => expect(calls()).toEqual([VERIFY]));
    setCookie("token", next);
    setCookie("refresh", "next-refresh");
    release();

    expect(await Promise.all(lookups)).toEqual([next, next]);
    expect(calls()).toEqual([VERIFY, VERIFY]);
    expect(await auth.getKeyValue("token")).toBe(next);
    expect(await auth.getKeyValue("refresh")).toBe("next-refresh");
  });

  it.each([
    [503, "refresh-credential", 0],
    [401, null, 1],
  ])("a %i refresh is tried once and leaves refresh token %s", async (status, refresh, logouts) => {
    respond.mockImplementation(() => json({}, status));
    const auth = initAuth();
    guardTokenRefresh(auth);

    expect(await Promise.all([auth.getToken(), auth.getToken()])).toEqual([null, null]);
    expect(calls()).toEqual([REFRESH]);
    expect(await auth.getKeyValue("refresh")).toBe(refresh);
    expect(await auth.getKeyValue("token")).toBeNull();
    expect(onLogout).toHaveBeenCalledTimes(logouts);
  });

  describe("host-session mode", () => {
    const hostSession = (token: string) => {
      localStorage.setItem(HOST_SESSION_ACCESS_KEY, token);
      const auth = initAuth({ BROWSER_SESSION_MODE: "host-session" });
      guardTokenRefresh(auth);
      return auth;
    };

    it("exchanges the host session once for an expired token, without a verify", async () => {
      const auth = hostSession(expiredJwt());
      const tokens = await Promise.all([auth.getToken(), auth.getToken()]);
      expect(calls()).toEqual([SESSION]);
      const stored = localStorage.getItem(HOST_SESSION_ACCESS_KEY);
      expect(stored).toEqual(expect.any(String));
      expect(tokens).toEqual([stored, stored]);
    });

    it.each([
      [503, 0],
      [401, 1],
    ])("resolves null on %i with no access token left", async (status, logouts) => {
      respond.mockImplementation(() => json({}, status));
      const auth = hostSession(expiredJwt());
      expect(await auth.getToken()).toBeNull();
      expect(calls()).toEqual([SESSION]);
      expect(localStorage.getItem(HOST_SESSION_ACCESS_KEY)).toBeNull();
      expect(onLogout).toHaveBeenCalledTimes(logouts);
    });

    it("does not sign back in when the session is cleared during a lookup", async () => {
      const release = holdFirstVerify();
      const auth = hostSession(validJwt("old"));
      const lookup = auth.getToken();
      await vi.waitFor(() => expect(calls()).toEqual([VERIFY]));
      await auth.clearCookies();
      release();

      expect(await lookup).toBeNull();
      expect(calls()).toEqual([VERIFY]);
      expect(localStorage.getItem(HOST_SESSION_ACCESS_KEY)).toBeNull();
    });
  });
});
