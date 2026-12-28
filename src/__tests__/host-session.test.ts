import AsyncStorage from "@react-native-async-storage/async-storage";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  __setDefaultRetrySleepForTests,
  Auth,
  type AuthConfig,
  HOST_SESSION_ACCESS_KEY,
} from "../index";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(),
    setItem: vi.fn(),
    removeItem: vi.fn(),
    multiRemove: vi.fn(),
  },
}));

const config: AuthConfig = {
  COOKIE_TOKEN_TTL: "300",
  COOKIE_REFRESH_TTL: "86400",
  COOKIE_SECURE: true,
  COOKIE_DOMAIN: "example.com",
  BASE_DOMAIN: "example.com",
  CURRENT_APP_DOMAIN: "app.example.com",
  LOGIN_PAGE_URL: "https://example.com/",
  AUTH_BASE_URL: "https://user.api.example.com",
  LAUNCHPAD_PAGE_URL: "https://example.com/",
  REFRESH_ENDPOINT: "/auth/token/refresh/",
  VERIFY_ENDPOINT: "/auth/token/verify/",
  TOKEN_ENDPOINT: "/auth/token/",
  LOGOUT_ENDPOINT: "/auth/logout/",
  BROWSER_SESSION_MODE: "host-session",
};

const SESSION_TOKEN_URL = "https://user.api.example.com/auth/session/token/";
const SESSION_LOGOUT_URL = "https://user.api.example.com/auth/session/logout/";
const VERIFY_URL = "https://user.api.example.com/auth/token/verify/";

function initAuth(overrides: Partial<AuthConfig> = {}) {
  Auth.initialize({ ...config, ...overrides });
  return Auth.getInstance();
}

function mockFetch(...responses: Array<Partial<Response> | Error>) {
  const fn = vi.fn();
  for (const item of responses) {
    if (item instanceof Error) fn.mockRejectedValueOnce(item);
    else fn.mockResolvedValueOnce(item);
  }
  vi.stubGlobal("fetch", fn);
  return fn;
}

function captureCookieWrites() {
  const writes: string[] = [];
  vi.spyOn(document, "cookie", "set").mockImplementation((value) => {
    writes.push(String(value));
  });
  return writes;
}

describe("host-session mode", () => {
  beforeEach(() => {
    Auth.reset();
    vi.resetAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
    __setDefaultRetrySleepForTests(async () => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("is accepted by initialize and still rejects unknown modes", () => {
    expect(() => initAuth()).not.toThrow();
    Auth.reset();
    expect(() =>
      initAuth({
        BROWSER_SESSION_MODE: "host-sesion" as unknown as AuthConfig["BROWSER_SESSION_MODE"],
      }),
    ).toThrow("BROWSER_SESSION_MODE");
  });

  it("keeps the access token in this origin only and never stores a refresh token or writes a cookie", async () => {
    const writes = captureCookieWrites();
    const auth = initAuth();

    await auth.setKeyValue({ key: "token", value: "access-1", maxAge: "300" });
    await auth.setKeyValue({ key: "refresh", value: "refresh-1", maxAge: "86400" });

    expect(HOST_SESSION_ACCESS_KEY).toBe("nx_access");
    expect(localStorage.getItem("nx_access")).toBe("access-1");
    expect(JSON.stringify({ ...localStorage })).not.toContain("refresh-1");
    expect(writes).toEqual([]);
    expect(await auth.getKeyValue("token")).toBe("access-1");
    expect(await auth.getKeyValue("refresh")).toBeNull();
    // The refresh credential is the auth host's HttpOnly cookie, so the app's token guard may always ask.
    expect(await auth.isKeyPresent("refresh")).toBe(true);

    await auth.clearCookies();
    expect(localStorage.getItem("nx_access")).toBeNull();
    expect(writes).toEqual([]); // the legacy cookies are left to apps still migrating
  });

  it("gets a token from the auth host session with credentials and the preflight header, never a bearer", async () => {
    const auth = initAuth();
    const fetchMock = mockFetch({
      ok: true,
      status: 200,
      json: async () => ({ access: "minted" }),
    });

    expect(await auth.getToken()).toBe("minted");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(SESSION_TOKEN_URL, {
      method: "POST",
      credentials: "include",
      headers: { "X-Netix-Session": "1" },
    });
    expect(localStorage.getItem("nx_access")).toBe("minted");
  });

  it("shares one token request between concurrent callers", async () => {
    const auth = initAuth();
    const fetchMock = mockFetch({
      ok: true,
      status: 200,
      json: async () => ({ access: "minted" }),
    });

    expect(await Promise.all([auth.getToken(), auth.getToken(), auth.reviveToken()])).toEqual([
      "minted",
      "minted",
      "minted",
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("nx_access")).toBe("minted");
  });

  it("does not repopulate the session when logout lands while a token request is in flight", async () => {
    captureCookieWrites();
    const auth = initAuth();
    const redirect = vi.spyOn(auth, "redirectToLoginPage").mockReturnValue(undefined);
    let resolveMint: (value: Partial<Response>) => void = () => {};
    const fetchMock = vi.fn((url: string) =>
      url === SESSION_TOKEN_URL
        ? new Promise<Partial<Response>>((resolve) => {
            resolveMint = resolve;
          })
        : Promise.resolve({ ok: true, status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const revive = auth.reviveToken();
    await vi.waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(SESSION_TOKEN_URL, expect.anything()),
    );
    await auth.logout();
    resolveMint({ ok: true, status: 200, json: async () => ({ access: "stale-mint" }) });

    expect(await revive).toEqual({ status: "failed", message: "Session changed" });
    expect(localStorage.getItem("nx_access")).toBeNull();
    expect(await auth.getKeyValue("token")).toBeNull();
    expect(redirect).toHaveBeenCalledTimes(1);
  });

  it("verifies a stored token and asks the session only when the server rejects it", async () => {
    const auth = initAuth();
    localStorage.setItem("nx_access", "stored");
    const fetchMock = mockFetch(
      { ok: true, status: 200 },
      { ok: false, status: 401 },
      { ok: true, status: 200, json: async () => ({ access: "fresh" }) },
    );

    expect(await auth.getToken()).toBe("stored");
    expect(fetchMock).toHaveBeenLastCalledWith(
      VERIFY_URL,
      expect.objectContaining({ credentials: "omit" }),
    );

    Auth.reset();
    const again = initAuth();
    expect(await again.getToken()).toBe("fresh");
    expect(fetchMock).toHaveBeenLastCalledWith(
      SESSION_TOKEN_URL,
      expect.objectContaining({ credentials: "include" }),
    );
  });

  it.each([401, 403, 404])("ends the session when the auth host answers %s", async (status) => {
    const auth = initAuth();
    const redirect = vi.spyOn(auth, "redirectToLoginPage").mockReturnValue(undefined);
    localStorage.setItem("nx_access", "stale");
    mockFetch({ ok: false, status });

    expect(await auth.reviveToken()).toEqual({ status });
    expect(redirect).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("nx_access")).toBeNull();
  });

  it("ends the session on a 200 without an access token", async () => {
    const auth = initAuth();
    const redirect = vi.spyOn(auth, "redirectToLoginPage").mockReturnValue(undefined);
    mockFetch({ ok: true, status: 200, json: async () => ({}) });

    expect(await auth.reviveToken()).toMatchObject({ status: "failed" });
    expect(redirect).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a 503", { ok: false, status: 503 } as Partial<Response>],
    ["a 429", { ok: false, status: 429 } as Partial<Response>],
    ["a network error", new TypeError("Load failed")],
  ])("keeps the session on %s", async (_, outcome) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const auth = initAuth();
    const redirect = vi.spyOn(auth, "redirectToLoginPage").mockReturnValue(undefined);
    mockFetch(outcome);

    const result = await auth.reviveToken();

    expect(typeof result).not.toBe("string");
    expect(redirect).not.toHaveBeenCalled();
  });

  it("logs out everywhere: auth host session, local token and the legacy shared cookies", async () => {
    const writes = captureCookieWrites();
    vi.spyOn(document, "cookie", "get").mockReturnValue(
      "refresh=legacy-refresh; token=legacy-access",
    );
    const auth = initAuth();
    const redirect = vi.spyOn(auth, "redirectToLoginPage").mockReturnValue(undefined);
    localStorage.setItem("nx_access", "current");
    const fetchMock = mockFetch({ ok: true, status: 200 });

    await auth.logout();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(SESSION_LOGOUT_URL, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-Netix-Session": "1",
        Authorization: "Bearer current",
      },
      body: JSON.stringify({ refresh: "legacy-refresh" }),
    });
    expect(localStorage.getItem("nx_access")).toBeNull();
    expect(writes).toHaveLength(2);
    expect(writes[0]).toMatch(/^token=; .*domain=example\.com/);
    expect(writes[1]).toMatch(/^refresh=; .*domain=example\.com/);
    expect(redirect).toHaveBeenCalledTimes(1);
  });

  it("still clears local state and redirects when the logout call fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    captureCookieWrites();
    const auth = initAuth();
    const redirect = vi.spyOn(auth, "redirectToLoginPage").mockReturnValue(undefined);
    localStorage.setItem("nx_access", "current");
    mockFetch(new TypeError("offline"));

    await expect(auth.logout()).resolves.toBeUndefined();
    expect(localStorage.getItem("nx_access")).toBeNull();
    expect(redirect).toHaveBeenCalledTimes(1);
  });

  it("logs in with credentials so the auth host can set its cookie, and keeps only the access token", async () => {
    const writes = captureCookieWrites();
    const auth = initAuth({ LOGOUT_ENDPOINT: undefined });
    vi.spyOn(auth, "redirectToSourcePage").mockReturnValue(undefined);
    const fetchMock = mockFetch({
      ok: true,
      status: 200,
      json: async () => ({ access: "new-access", refresh: "new-refresh" }),
    });

    expect(await auth.login("user", "password")).toBe(true);

    expect(fetchMock).toHaveBeenCalledWith(
      "https://user.api.example.com/auth/token/",
      expect.objectContaining({ method: "POST", credentials: "include" }),
    );
    expect(localStorage.getItem("nx_access")).toBe("new-access");
    expect(JSON.stringify({ ...localStorage })).not.toContain("new-refresh");
    expect(writes).toEqual([]);
  });

  it("does not change native platforms", async () => {
    const auth = initAuth({ NATIVE_PLATFORM: true });
    vi.mocked(AsyncStorage.getItem).mockResolvedValueOnce("native-refresh");

    await auth.setKeyValue({ key: "refresh", value: "native-refresh" });

    expect(AsyncStorage.setItem).toHaveBeenCalledWith("refresh", "native-refresh");
    expect(await auth.getKeyValue("refresh")).toBe("native-refresh");
    expect(localStorage.length).toBe(0);
  });

  it("keeps a native NATIVE_STORAGE adapter in charge of both credentials", async () => {
    const store = new Map<string, string>();
    const nativeStorage = {
      getItem: vi.fn(async (key: string) => store.get(key) ?? null),
      setItem: vi.fn(async (key: string, value: string) => {
        store.set(key, value);
      }),
      removeItem: vi.fn(async (key: string) => {
        store.delete(key);
      }),
    };
    const auth = initAuth({ NATIVE_PLATFORM: true, NATIVE_STORAGE: nativeStorage });

    await auth.setKeyValue({ key: "token", value: "secure-access" });
    await auth.setKeyValue({ key: "refresh", value: "secure-refresh" });

    expect(await auth.getKeyValue("token")).toBe("secure-access");
    expect(await auth.getKeyValue("refresh")).toBe("secure-refresh");
    expect([...store.keys()]).toEqual(["token", "refresh"]);
    expect(localStorage.length).toBe(0);
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();

    await auth.clearCookies();
    expect(store.size).toBe(0);
  });
});
