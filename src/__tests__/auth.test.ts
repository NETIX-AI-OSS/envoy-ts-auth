import AsyncStorage from "@react-native-async-storage/async-storage";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { __setDefaultRetrySleepForTests, Auth, type AuthConfig, isSessionError } from "../index";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(),
    setItem: vi.fn(),
    removeItem: vi.fn(),
    multiRemove: vi.fn(),
  },
}));

const baseConfig: AuthConfig = {
  COOKIE_TOKEN_TTL: "300",
  COOKIE_REFRESH_TTL: "86400",
  COOKIE_SECURE: true,
  COOKIE_DOMAIN: ".example.com",
  BASE_DOMAIN: "example.com",
  CURRENT_APP_DOMAIN: "app.example.com",
  LOGIN_PAGE_URL: "https://auth.example.com/login",
  AUTH_BASE_URL: "https://auth.example.com",
  LAUNCHPAD_PAGE_URL: "https://app.example.com",
  REFRESH_ENDPOINT: "/auth/token/refresh/",
  VERIFY_ENDPOINT: "/auth/token/verify/",
  TOKEN_ENDPOINT: "/auth/token/",
};

function initAuth(overrides: Partial<AuthConfig> = {}) {
  Auth.initialize({ ...baseConfig, ...overrides });
  return Auth.getInstance();
}

function stubLocation(url: string) {
  const parsed = new URL(url);
  const locationMock = {
    href: parsed.toString(),
    search: parsed.search,
    hostname: parsed.hostname,
    replace: vi.fn(),
  } as unknown as Location;
  vi.stubGlobal("location", locationMock);
  return locationMock;
}

// A real browser keeps reporting the old href until the navigation commits.
function stubLocationRecordingHref(url: string) {
  const parsed = new URL(url);
  const assignments: string[] = [];
  vi.stubGlobal("location", {
    get href() {
      return parsed.toString();
    },
    set href(value: string) {
      assignments.push(value);
    },
    search: parsed.search,
    hostname: parsed.hostname,
    replace: vi.fn(),
  } as unknown as Location);
  return assignments;
}

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function mockFetch(...responses: Array<Partial<Response> | (() => Promise<unknown>)>) {
  const fn = vi.fn();
  for (const item of responses) {
    if (typeof item === "function") fn.mockImplementationOnce(item);
    else fn.mockResolvedValueOnce(item);
  }
  vi.stubGlobal("fetch", fn);
  return fn;
}

function arrangeSession(
  configOverrides: Partial<AuthConfig> = {},
  tokenValue: string | null = "stored-credential",
) {
  const auth = initAuth(configOverrides);
  vi.spyOn(auth, "isKeyPresent").mockResolvedValue(tokenValue !== null);
  vi.spyOn(auth, "getKeyValue").mockResolvedValue(tokenValue);
  const clearCookies = vi.spyOn(auth, "clearCookies").mockResolvedValue(undefined);
  const redirect = vi.spyOn(auth, "redirectToLoginPage").mockReturnValue(undefined);
  return { auth, clearCookies, redirect };
}

describe("Auth", () => {
  let retrySleep: ReturnType<typeof vi.fn<(ms: number) => Promise<void>>>;

  beforeEach(() => {
    Auth.reset();
    vi.resetAllMocks();
    vi.unstubAllGlobals();
    retrySleep = vi.fn<(ms: number) => Promise<void>>(async () => {});
    __setDefaultRetrySleepForTests(retrySleep);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ── Initialization & lifecycle ────────────────────────────────────────────

  describe("initialize, getInstance, reset", () => {
    it("supports legacy shared-cookie default, native bff-only, domain normalization, and reset", () => {
      expect(() => Auth.initialize(baseConfig)).not.toThrow();
      expect(Auth.getInstance()).toBeDefined();
      expect(() => Auth.initialize(baseConfig)).toThrow("already initialized");

      Auth.reset();
      expect(() => Auth.getInstance()).toThrow("not initialized");

      expect(() =>
        Auth.initialize({
          ...baseConfig,
          NATIVE_PLATFORM: true,
          BROWSER_SESSION_MODE: "bff-only",
          BASE_DOMAIN: " .Example.COM. ",
          CURRENT_APP_DOMAIN: "APP.example.com.",
        }),
      ).not.toThrow();
    });

    it.each([
      [
        "missing required property",
        (() => {
          const c = { ...baseConfig } as Partial<AuthConfig>;
          delete c.AUTH_BASE_URL;
          return c as AuthConfig;
        })(),
        "AUTH_BASE_URL",
      ],
      [
        "bff-only on web",
        { ...baseConfig, BROWSER_SESSION_MODE: "bff-only" as const },
        "disabled in bff-only mode",
      ],
      [
        "unknown BROWSER_SESSION_MODE",
        { ...baseConfig, BROWSER_SESSION_MODE: "bff-onyl" } as unknown as AuthConfig,
        "BROWSER_SESSION_MODE",
      ],
      ["empty BASE_DOMAIN", { ...baseConfig, BASE_DOMAIN: "  ...  " }, "BASE_DOMAIN"],
      [
        "deeper subdomain CURRENT_APP_DOMAIN",
        { ...baseConfig, CURRENT_APP_DOMAIN: "deep.app.example.com" },
        "CURRENT_APP_DOMAIN",
      ],
    ])("rejects invalid config (%s)", (_, config, expected) => {
      expect(() => Auth.initialize(config)).toThrow(expected);
    });
  });

  // ── Storage helpers & cookie attributes ───────────────────────────────────

  describe("storage and cookie attributes", () => {
    function captureCookieWrites() {
      const writes: string[] = [];
      vi.spyOn(document, "cookie", "set").mockImplementation((value) => {
        writes.push(String(value));
      });
      return writes;
    }

    it("reads web cookies, checks key presence, and skips malformed encoding", async () => {
      const auth = initAuth();
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.spyOn(document, "cookie", "get").mockReturnValue(
        "token=abc123; bad=%E0%A4%A; mykey=myvalue",
      );

      expect(auth.allCookies()).toEqual({ token: "abc123", mykey: "myvalue" });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(await auth.isKeyPresent("mykey")).toBe(true);
      expect(await auth.isKeyPresent("nonexistent_key_xyz")).toBe(false);
    });

    it("uses AsyncStorage on native platform, including v3 removeMany fallback", async () => {
      const onLogout = vi.fn();
      const auth = initAuth({ NATIVE_PLATFORM: true, ON_LOGOUT: onLogout });
      expect(auth.allCookies()).toEqual({ message: "Unavailable" });

      vi.mocked(AsyncStorage.getItem)
        .mockResolvedValueOnce("native-tok")
        .mockRejectedValueOnce(new Error("storage failure"))
        .mockResolvedValueOnce("native-tok")
        .mockResolvedValueOnce(undefined as unknown as string);
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

      expect(await auth.isKeyPresent("token")).toBe(true);
      expect(await auth.isKeyPresent("token")).toBe(false);
      expect(consoleError).toHaveBeenCalled();
      expect(await auth.getKeyValue("token")).toBe("native-tok");
      expect(await auth.getKeyValue("missing")).toBeNull();

      await auth.setKeyValue({ key: "token", value: "written" });
      expect(AsyncStorage.setItem).toHaveBeenCalledWith("token", "written");

      await auth.clearCookies();
      expect(AsyncStorage.multiRemove).toHaveBeenCalledWith(["token", "refresh"]);

      vi.mocked(AsyncStorage.multiRemove).mockClear();
      const removeMany = vi.fn(async () => {});
      Object.assign(AsyncStorage, { removeMany });
      try {
        vi.mocked(AsyncStorage.getItem).mockResolvedValue(null);
        await expect(auth.getToken()).resolves.toBeNull();
        expect(removeMany).toHaveBeenCalledWith(["token", "refresh"]);
        expect(AsyncStorage.multiRemove).not.toHaveBeenCalled();
        expect(onLogout).toHaveBeenCalled();
      } finally {
        Reflect.deleteProperty(AsyncStorage, "removeMany");
      }
    });

    it("keeps native tokens in NATIVE_STORAGE, never AsyncStorage, when an adapter is configured", async () => {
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
      const onLogout = vi.fn();
      const auth = initAuth({
        NATIVE_PLATFORM: true,
        NATIVE_STORAGE: nativeStorage,
        ON_LOGOUT: onLogout,
      });

      await auth.setKeyValue({ key: "token", value: "secure-access" });
      await auth.setKeyValue({ key: "refresh", value: "secure-refresh" });
      expect(await auth.isKeyPresent("token")).toBe(true);
      expect(await auth.getKeyValue("token")).toBe("secure-access");
      expect(await auth.getKeyValue("missing")).toBeNull();

      // A rejected refresh ends the session: both credentials leave the secure store.
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => new Response("{}", { status: 401 })),
      );
      await expect(auth.getToken()).resolves.toBeNull();
      expect(store.size).toBe(0);
      expect(nativeStorage.removeItem).toHaveBeenCalledWith("token");
      expect(nativeStorage.removeItem).toHaveBeenCalledWith("refresh");
      expect(onLogout).toHaveBeenCalled();

      store.set("token", "again");
      store.set("refresh", "again");
      await auth.clearCookies();
      expect(store.size).toBe(0);

      for (const method of ["getItem", "setItem", "removeItem", "multiRemove"] as const) {
        expect(AsyncStorage[method]).not.toHaveBeenCalled();
      }
    });

    it("rejects a NATIVE_STORAGE adapter that is missing a method", () => {
      const incomplete = { getItem: async () => null, setItem: async () => {} };
      expect(() =>
        Auth.initialize({
          ...baseConfig,
          NATIVE_PLATFORM: true,
          NATIVE_STORAGE: incomplete as unknown as AuthConfig["NATIVE_STORAGE"],
        }),
      ).toThrow("NATIVE_STORAGE must provide getItem, setItem and removeItem");
    });

    it("reads a failing NATIVE_STORAGE key as null without deleting anything", async () => {
      const store = new Map([
        ["token", "secure-access"],
        ["refresh", "secure-refresh"],
      ]);
      const nativeStorage = {
        getItem: vi.fn(async (key: string) => store.get(key) ?? null),
        setItem: vi.fn(async () => {}),
        removeItem: vi.fn(async (key: string) => {
          store.delete(key);
        }),
      };
      const auth = initAuth({ NATIVE_PLATFORM: true, NATIVE_STORAGE: nativeStorage });
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
      nativeStorage.getItem.mockRejectedValueOnce(new Error("keychain unavailable"));

      await expect(auth.getKeyValue("token")).resolves.toBeNull();
      expect(consoleError).toHaveBeenCalledWith(
        "Error reading key from native storage:",
        expect.any(Error),
      );
      // The read failure alone removes no credential; the next read sees the token again.
      expect(nativeStorage.removeItem).not.toHaveBeenCalled();
      expect([...store.keys()]).toEqual(["token", "refresh"]);
      await expect(auth.getKeyValue("token")).resolves.toBe("secure-access");
    });

    describe("unreadable NATIVE_STORAGE (INV-3)", () => {
      const setup = () => {
        const store = new Map([
          ["token", "secure-access"],
          ["refresh", "secure-refresh"],
        ]);
        let locked = true;
        const nativeStorage = {
          getItem: vi.fn(async (key: string) => {
            // e.g. iOS before the first unlock after a reboot: every read rejects.
            if (locked) throw new Error("errSecInteractionNotAllowed");
            return store.get(key) ?? null;
          }),
          setItem: vi.fn(async (key: string, value: string) => {
            store.set(key, value);
          }),
          removeItem: vi.fn(async (key: string) => {
            store.delete(key);
          }),
        };
        const onLogout = vi.fn();
        const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
        vi.stubGlobal("fetch", fetchMock);
        vi.spyOn(console, "error").mockImplementation(() => {});
        const auth = initAuth({
          NATIVE_PLATFORM: true,
          NATIVE_STORAGE: nativeStorage,
          ON_LOGOUT: onLogout,
        });
        const unlock = () => {
          locked = false;
        };
        return { auth, store, nativeStorage, onLogout, fetchMock, unlock };
      };

      const unavailable = { status: "failed", message: "Token storage unavailable" };

      it("reviveToken keeps both credentials and does not log out", async () => {
        const { auth, store, nativeStorage, onLogout, fetchMock } = setup();
        await expect(auth.reviveToken()).resolves.toEqual(unavailable);
        expect(nativeStorage.removeItem).not.toHaveBeenCalled();
        expect(onLogout).not.toHaveBeenCalled();
        expect(fetchMock).not.toHaveBeenCalled();
        expect([...store.entries()]).toEqual([
          ["token", "secure-access"],
          ["refresh", "secure-refresh"],
        ]);
      });

      it("verifyToken keeps both credentials and does not log out", async () => {
        const { auth, store, nativeStorage, onLogout } = setup();
        await expect(auth.verifyToken()).resolves.toEqual(unavailable);
        expect(nativeStorage.removeItem).not.toHaveBeenCalled();
        expect(onLogout).not.toHaveBeenCalled();
        expect([...store.keys()]).toEqual(["token", "refresh"]);
      });

      it("getToken resolves null, then works once the store can be read again", async () => {
        const { auth, store, nativeStorage, onLogout, unlock } = setup();
        await expect(auth.getToken()).resolves.toBeNull();
        expect(nativeStorage.removeItem).not.toHaveBeenCalled();
        expect(onLogout).not.toHaveBeenCalled();
        expect([...store.keys()]).toEqual(["token", "refresh"]);

        unlock();
        await expect(auth.getToken()).resolves.toBe("secure-access");
      });

      it("a readable store without a refresh token still ends the session", async () => {
        const { auth, store, onLogout, unlock } = setup();
        unlock();
        store.clear();
        await expect(auth.reviveToken()).resolves.toEqual({
          status: "failed",
          message: "Refresh token cookie, not found. Please log in",
        });
        expect(onLogout).toHaveBeenCalledTimes(1);
      });
    });

    it('reads a missing AsyncStorage key as null, not the string "null"', async () => {
      const auth = initAuth({ NATIVE_PLATFORM: true });
      vi.mocked(AsyncStorage.getItem).mockResolvedValueOnce(null);
      expect(await auth.getKeyValue("token")).toBeNull();
    });

    it("writes Secure + SameSite=None when COOKIE_SECURE is true, and SameSite=Lax when false", async () => {
      const writes = captureCookieWrites();
      await initAuth().setKeyValue({ key: "token", value: "abc", maxAge: "86400" });
      expect(writes[0]).toMatch(/^token=abc; .*domain=\.example\.com.*secure; sameSite=None/);

      Auth.reset();
      writes.length = 0;
      const insecure = initAuth({ COOKIE_SECURE: false, COOKIE_DOMAIN: "" });
      await insecure.setKeyValue({ key: "token", value: "abc" });
      expect(writes[0]).toMatch(/^token=abc; .*sameSite=Lax/);
      expect(writes[0]).not.toMatch(/secure|domain=|None/);

      writes.length = 0;
      await insecure.clearCookies();
      expect(writes).toHaveLength(2);
      expect(writes[0]).toMatch(/^token=; path=\/; sameSite=Lax; expires=/);
      expect(writes[1]).toMatch(/^refresh=; path=\/; sameSite=Lax; expires=/);
      expect(writes.join("\n")).not.toMatch(/secure|domain=|None/);
    });
  });

  // ── Token lifecycle ───────────────────────────────────────────────────────

  describe("getToken", () => {
    it("verifies, caches within 60s, invalidates on storage change, and re-verifies after expiry", async () => {
      const auth = initAuth();
      let now = 1_000;
      vi.spyOn(Date, "now").mockImplementation(() => now);
      vi.spyOn(auth, "isKeyPresent").mockResolvedValue(true);
      let stored = "first-account-token";
      vi.spyOn(auth, "getKeyValue").mockImplementation(async () => stored);
      const fetchMock = vi.fn().mockResolvedValue({ status: 200, ok: true });
      vi.stubGlobal("fetch", fetchMock);

      expect(await auth.getToken()).toBe("first-account-token");
      expect(await auth.getToken()).toBe("first-account-token");
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // Cross-tab token swap invalidates in-memory cache immediately.
      stored = "second-account-token";
      expect(await auth.getToken()).toBe("second-account-token");
      expect(fetchMock).toHaveBeenCalledTimes(2);

      // Advancing past CACHE_DURATION (60s) forces re-verification.
      now += 61_000;
      expect(await auth.getToken()).toBe("second-account-token");
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    it("falls back to reviveToken when no access token is present", async () => {
      const auth = initAuth();
      vi.spyOn(auth, "isKeyPresent").mockResolvedValue(false);
      const revive = vi.spyOn(auth, "reviveToken").mockResolvedValue("revived-token");

      expect(await auth.getToken()).toBe("revived-token");
      expect(revive).toHaveBeenCalledTimes(1);
    });

    it("withholds token without clearing session on network errors, and avoids rereading after 401", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const { auth, clearCookies, redirect } = arrangeSession();
      vi.spyOn(auth, "getKeyValue")
        .mockResolvedValueOnce("stored-token")
        .mockResolvedValueOnce("stored-refresh");
      const netFail = vi.fn().mockRejectedValue(new TypeError("Load failed"));
      vi.stubGlobal("fetch", netFail);

      await expect(auth.getToken()).resolves.toBeNull();
      expect(netFail).toHaveBeenCalledTimes(2);
      expect(clearCookies).not.toHaveBeenCalled();
      expect(redirect).not.toHaveBeenCalled();

      Auth.reset();
      const auth2 = initAuth();
      vi.spyOn(auth2, "isKeyPresent").mockResolvedValue(true);
      const getKeyValue = vi
        .spyOn(auth2, "getKeyValue")
        .mockResolvedValueOnce("stored-token")
        .mockResolvedValueOnce("stored-refresh");
      vi.spyOn(auth2, "redirectToLoginPage").mockReturnValue(undefined);
      mockFetch({ ok: false, status: 401 }, { ok: false, status: 401 });

      expect(await auth2.getToken()).toBeNull();
      expect(getKeyValue).toHaveBeenCalledTimes(2);
    });

    it("clears a server-rejected access token without attempting refresh on 403", async () => {
      const { auth, clearCookies, redirect } = arrangeSession({}, "revoked-token");
      const fetchMock = mockFetch({ ok: false, status: 403 });

      expect(await auth.getToken()).toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(clearCookies).toHaveBeenCalled();
      expect(redirect).toHaveBeenCalled();
    });
  });

  describe("reviveToken and verifyToken", () => {
    it.each([
      ["missing refresh cookie", false, null],
      ["null refresh token value", true, null],
    ])("reviveToken ends session when %s", async (_, present, value) => {
      const auth = initAuth();
      vi.spyOn(auth, "isKeyPresent").mockResolvedValue(present);
      vi.spyOn(auth, "getKeyValue").mockResolvedValue(value);
      const clearCookies = vi.spyOn(auth, "clearCookies").mockResolvedValue(undefined);
      const redirect = vi.spyOn(auth, "redirectToLoginPage").mockReturnValue(undefined);

      expect(await auth.reviveToken()).toMatchObject({ status: "failed" });
      expect(clearCookies).toHaveBeenCalled();
      expect(redirect).toHaveBeenCalled();
    });

    it("reviveToken persists access token, optional rotated refresh token, and configured TTL matching login", async () => {
      const auth = initAuth({ COOKIE_TOKEN_TTL: "43200", COOKIE_REFRESH_TTL: "172800" });
      vi.spyOn(auth, "isKeyPresent").mockResolvedValue(true);
      vi.spyOn(auth, "getKeyValue").mockResolvedValue("old-refresh");
      vi.spyOn(auth, "clearCookies").mockResolvedValue(undefined);
      vi.spyOn(auth, "redirectToSourcePage").mockReturnValue(undefined);
      const setKeyValue = vi.spyOn(auth, "setKeyValue").mockResolvedValue(undefined);
      mockFetch(
        { ok: true, status: 200, json: async () => ({ access: "access-1" }) },
        { ok: true, status: 200, json: async () => ({ access: "access-2", refresh: "refresh-2" }) },
        { ok: true, status: 200, json: async () => ({ access: "access-3", refresh: "refresh-3" }) },
      );

      expect(await auth.reviveToken()).toBe("access-1");
      expect(setKeyValue).toHaveBeenCalledWith({
        key: "token",
        value: "access-1",
        maxAge: "43200",
      });
      expect(setKeyValue).toHaveBeenCalledTimes(1);

      expect(await auth.reviveToken()).toBe("access-2");
      expect(setKeyValue).toHaveBeenCalledWith({
        key: "refresh",
        value: "refresh-2",
        maxAge: "172800",
      });

      await auth.login("user", "pass");
      const tokenTtls = setKeyValue.mock.calls
        .map(([data]) => data)
        .filter((d) => d.key === "token")
        .map((d) => d.maxAge);
      expect(tokenTtls).toEqual(["43200", "43200", "43200"]);
    });

    it.each([400, 401, 403, 404])("reviveToken ends session on %i", async (status) => {
      const { auth, clearCookies, redirect } = arrangeSession();
      mockFetch({ ok: false, status });

      expect(await auth.reviveToken()).toMatchObject({ status });
      expect(clearCookies).toHaveBeenCalled();
      expect(redirect).toHaveBeenCalled();
    });

    it("reviveToken ends session when 200 payload lacks access token", async () => {
      const { auth, clearCookies, redirect } = arrangeSession();
      mockFetch({ ok: true, status: 200, json: async () => ({}) });

      expect(await auth.reviveToken()).toMatchObject({ status: "failed" });
      expect(clearCookies).toHaveBeenCalled();
      expect(redirect).toHaveBeenCalled();
    });

    it.each([408, 429, 500, 502, 503])(
      "reviveToken keeps session on retryable %i",
      async (status) => {
        const { auth, clearCookies, redirect } = arrangeSession();
        mockFetch({ ok: false, status });

        expect(await auth.reviveToken()).toEqual({ status });
        expect(clearCookies).not.toHaveBeenCalled();
        expect(redirect).not.toHaveBeenCalled();
      },
    );

    it("reviveToken keeps session on network throw", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const { auth, clearCookies, redirect } = arrangeSession();
      vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Load failed")));

      expect(await auth.reviveToken()).toMatchObject({ status: "failed" });
      expect(clearCookies).not.toHaveBeenCalled();
      expect(redirect).not.toHaveBeenCalled();
    });

    it("verifyToken succeeds on 200, revives on 401/missing/empty access token, and ends session without refresh", async () => {
      const { auth, clearCookies, redirect } = arrangeSession();
      mockFetch({ ok: true, status: 200 });
      expect(await auth.verifyToken()).toEqual({ status: "ok" });

      // 401 triggers reviveToken (success and failure paths)
      mockFetch(
        { ok: false, status: 401 },
        { ok: true, status: 200, json: async () => ({ access: "revived" }) },
      );
      vi.spyOn(auth, "setKeyValue").mockResolvedValue(undefined);
      expect(await auth.verifyToken()).toEqual({ status: "ok" });

      mockFetch({ ok: false, status: 401 }, { ok: false, status: 401 });
      expect(await auth.verifyToken()).toEqual({ status: 401 });

      // Missing access token with live refresh revives cleanly
      vi.spyOn(auth, "isKeyPresent")
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);
      mockFetch({ ok: true, status: 200, json: async () => ({ access: "from-missing" }) });
      expect(await auth.verifyToken()).toEqual({ status: "ok" });

      // Empty access token next to live refresh revives instead of destroying refresh
      clearCookies.mockClear();
      redirect.mockClear();
      vi.spyOn(auth, "isKeyPresent").mockResolvedValue(true);
      vi.spyOn(auth, "getKeyValue")
        .mockResolvedValueOnce("")
        .mockResolvedValue("live-refresh-token");
      mockFetch({ ok: true, status: 200, json: async () => ({ access: "from-empty" }) });
      expect(await auth.verifyToken()).toEqual({ status: "ok" });
      expect(clearCookies).not.toHaveBeenCalled();
      expect(redirect).not.toHaveBeenCalled();

      // No refresh token ends session
      vi.spyOn(auth, "isKeyPresent").mockResolvedValue(false);
      expect(await auth.verifyToken()).toMatchObject({ status: "failed" });
      expect(clearCookies).toHaveBeenCalled();
      expect(redirect).toHaveBeenCalled();
    });

    it.each([400, 403, 404])("verifyToken ends session on %i", async (status) => {
      const { auth, clearCookies, redirect } = arrangeSession();
      mockFetch({ ok: false, status });

      expect(await auth.verifyToken()).toMatchObject({ status });
      expect(clearCookies).toHaveBeenCalled();
      expect(redirect).toHaveBeenCalled();
    });

    it.each([429, 503])("verifyToken keeps session on retryable %i", async (status) => {
      const { auth, clearCookies, redirect } = arrangeSession();
      mockFetch({ ok: false, status });

      expect(await auth.verifyToken()).toEqual({ status });
      expect(clearCookies).not.toHaveBeenCalled();
      expect(redirect).not.toHaveBeenCalled();
    });

    it("verifyToken keeps session on network throw", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const { auth, clearCookies, redirect } = arrangeSession();
      vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Load failed")));

      expect(await auth.verifyToken()).toMatchObject({ status: "failed" });
      expect(clearCookies).not.toHaveBeenCalled();
      expect(redirect).not.toHaveBeenCalled();
    });

    // Expired refresh cookie: getUser/getPermissions must redirect rather than silently returning no permissions.
    it("redirects to login on expired browser session without calling /auth/me/", async () => {
      const { auth, clearCookies, redirect } = arrangeSession({}, null);
      const fetchMock = mockFetch();

      expect(await auth.getUser()).toBeNull();
      expect(await auth.getPermissions()).toBeUndefined();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(clearCookies).toHaveBeenCalled();
      expect(redirect).toHaveBeenCalled();
    });
  });

  // ── Cookie omission & single-attempt POST call sites ──────────────────────

  describe("transport policies (credentials omit & single-attempt POSTs)", () => {
    it.each([
      ["login", async (auth: Auth) => auth.login("user", "pass")],
      ["reviveToken", async (auth: Auth) => auth.reviveToken()],
      ["verifyToken", async (auth: Auth) => auth.verifyToken()],
      ["getToken verify", async (auth: Auth) => auth.getToken()],
      ["logout revoke", async (auth: Auth) => auth.logout()],
    ])("omits ambient cookies on %s", async (_, run) => {
      const auth = initAuth({ LOGOUT_ENDPOINT: "/auth/logout/" });
      vi.spyOn(auth, "isKeyPresent").mockResolvedValue(true);
      vi.spyOn(auth, "getKeyValue").mockResolvedValue("tok");
      vi.spyOn(auth, "setKeyValue").mockResolvedValue(undefined);
      vi.spyOn(auth, "clearCookies").mockResolvedValue(undefined);
      vi.spyOn(auth, "redirectToSourcePage").mockReturnValue(undefined);
      vi.spyOn(auth, "redirectToLoginPage").mockReturnValue(undefined);
      const fetchMock = vi.fn().mockResolvedValue({
        status: 200,
        ok: true,
        json: async () => ({ access: "access-tok", refresh: "refresh-tok" }),
      });
      vi.stubGlobal("fetch", fetchMock);

      await run(auth);
      expect(fetchMock).toHaveBeenCalled();
      for (const [, init] of fetchMock.mock.calls) {
        expect(init).toMatchObject({ credentials: "omit" });
      }
    });

    it.each([
      ["login", async (auth: Auth) => auth.login("user", "pass")],
      ["reviveToken", async (auth: Auth) => auth.reviveToken()],
      ["verifyToken", async (auth: Auth) => auth.verifyToken()],
    ])("never auto-retries POST call site %s on 503", async (_, run) => {
      const auth = initAuth();
      vi.spyOn(auth, "isKeyPresent").mockResolvedValue(true);
      vi.spyOn(auth, "getKeyValue").mockResolvedValue("tok");
      const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 503 });
      vi.stubGlobal("fetch", fetchMock);

      await run(auth);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  // ── Login & Logout ────────────────────────────────────────────────────────

  describe("login and logout", () => {
    it("stores credentials, invalidates previous account cache, and revokes previous session on login", async () => {
      const auth = initAuth({ LOGOUT_ENDPOINT: "/auth/logout/" });
      const stored = new Map([
        ["token", "old-token"],
        ["refresh", "old-refresh"],
      ]);
      vi.spyOn(auth, "getToken").mockImplementation(async () => stored.get("token") ?? null);
      vi.spyOn(auth, "getKeyValue").mockImplementation(async (key) => stored.get(key) ?? null);
      vi.spyOn(auth, "setKeyValue").mockImplementation(async ({ key, value }) => {
        stored.set(key, value);
      });
      vi.spyOn(auth, "redirectToSourcePage").mockReturnValue(undefined);
      const fetchMock = mockFetch(
        { ok: true, json: async () => ({ id: 1, username: "old-account" }) },
        {
          status: 200,
          ok: true,
          json: async () => ({ access: "new-access", refresh: "new-refresh" }),
        },
        { status: 200, ok: true },
        { ok: true, json: async () => ({ id: 2, username: "new-account" }) },
      );

      expect(await auth.getUser()).toMatchObject({ id: 1 });
      expect(await auth.login("new-account", "password")).toBe(true);
      expect(stored.get("token")).toBe("new-access");
      expect(stored.get("refresh")).toBe("new-refresh");
      expect(fetchMock).toHaveBeenCalledWith(
        "https://auth.example.com/auth/logout/",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({ Authorization: "Bearer old-token" }),
          body: JSON.stringify({ refresh: "old-refresh" }),
        }),
      );
      expect(await auth.getUser()).toMatchObject({ id: 2 });
    });

    it("returns false and clears cookies on missing refresh/access or network failure during login", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const auth = initAuth();
      const clearCookies = vi.spyOn(auth, "clearCookies").mockResolvedValue(undefined);

      mockFetch({ status: 200, ok: true, json: async () => ({ access: "only-access" }) });
      expect(await auth.login("u", "p")).toBe(false);
      expect(clearCookies).toHaveBeenCalledTimes(1);

      mockFetch({ status: 200, ok: true, json: async () => ({ refresh: "only-refresh" }) });
      expect(await auth.login("u", "p")).toBe(false);

      vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
      expect(await auth.login("u", "p")).toBe(false);
      expect(clearCookies).toHaveBeenCalledTimes(2);
    });

    it("re-arms redirect de-duplication after a successful login", async () => {
      const onLogout = vi.fn();
      const auth = initAuth({ ON_LOGOUT: onLogout });
      vi.spyOn(auth, "isKeyPresent").mockResolvedValue(false);
      vi.spyOn(auth, "clearCookies").mockResolvedValue(undefined);
      vi.spyOn(auth, "setKeyValue").mockResolvedValue(undefined);
      vi.spyOn(auth, "redirectToSourcePage").mockReturnValue(undefined);
      mockFetch({ status: 200, ok: true, json: async () => ({ access: "a", refresh: "r" }) });

      await auth.getToken();
      expect(onLogout).toHaveBeenCalledTimes(1);

      expect(await auth.login("u", "p")).toBe(true);
      await auth.getToken();
      expect(onLogout).toHaveBeenCalledTimes(2);
    });

    it("logout clears local state, best-effort revokes server session, and tolerates errors", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const auth = initAuth({ LOGOUT_ENDPOINT: "/auth/logout/" });
      const getKeyValue = vi.spyOn(auth, "getKeyValue");
      const clearCookies = vi.spyOn(auth, "clearCookies").mockResolvedValue(undefined);
      const redirect = vi.spyOn(auth, "redirectToLoginPage").mockReturnValue(undefined);

      // Configured endpoint + stored tokens -> POST revoke
      getKeyValue.mockResolvedValueOnce("access-token").mockResolvedValueOnce("refresh-token");
      const okFetch = mockFetch({ ok: true, status: 200 });
      await auth.logout();
      expect(okFetch).toHaveBeenCalledWith(
        "https://auth.example.com/auth/logout/",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({ Authorization: "Bearer access-token" }),
          body: JSON.stringify({ refresh: "refresh-token" }),
        }),
      );
      expect(clearCookies).toHaveBeenCalledTimes(1);
      expect(redirect).toHaveBeenCalledTimes(1);

      // Network failure on revoke -> still clears & redirects
      getKeyValue.mockResolvedValueOnce("access-token").mockResolvedValueOnce("refresh-token");
      vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
      await expect(auth.logout()).resolves.toBeUndefined();
      expect(clearCookies).toHaveBeenCalledTimes(2);

      // Storage error + no tokens -> skips revoke fetch, still clears & redirects
      getKeyValue.mockRejectedValueOnce(new Error("storage broken"));
      const unusedFetch = mockFetch();
      await expect(auth.logout()).resolves.toBeUndefined();
      expect(unusedFetch).not.toHaveBeenCalled();
      expect(clearCookies).toHaveBeenCalledTimes(3);
      expect(redirect).toHaveBeenCalledTimes(3);
    });
  });

  // ── Redirects & isLoggedIn ────────────────────────────────────────────────

  describe("redirects and isLoggedIn", () => {
    it("appends continue only for matching app domain and never loops on login page", async () => {
      const auth = initAuth();
      const appLoc = stubLocation("https://app.example.com/workspace?tab=1");
      auth.redirectToLoginPage();
      const redirected = new URL(appLoc.href);
      expect(redirected.origin + redirected.pathname).toBe("https://auth.example.com/login");
      expect(redirected.searchParams.get("continue")).toBe(
        "https://app.example.com/workspace?tab=1",
      );

      Auth.reset();
      const deepAuth = initAuth();
      const deepLoc = stubLocation("https://deep.app.example.com/workspace");
      deepAuth.redirectToLoginPage();
      expect(new URL(deepLoc.href).searchParams.has("continue")).toBe(false);

      // Already on login page (with query or trailing slash mismatch) -> no-op
      Auth.reset();
      const loginAuth = initAuth();
      vi.spyOn(loginAuth, "isKeyPresent").mockResolvedValue(false);
      vi.spyOn(loginAuth, "clearCookies").mockResolvedValue(undefined);
      const samePage = stubLocationRecordingHref(
        "https://auth.example.com/login?continue=https%3A%2F%2Fapp.example.com%2Fhome",
      );
      expect(await loginAuth.getToken()).toBeNull();
      expect(samePage).toEqual([]);

      Auth.reset();
      const rootLoginAuth = initAuth({
        LOGIN_PAGE_URL: "https://example.com/",
        CURRENT_APP_DOMAIN: "example.com",
      });
      vi.spyOn(rootLoginAuth, "isKeyPresent").mockResolvedValue(false);
      vi.spyOn(rootLoginAuth, "clearCookies").mockResolvedValue(undefined);
      const rootPage = stubLocationRecordingHref("https://example.com");
      expect(await rootLoginAuth.getUser()).toBeNull();
      expect(rootPage).toEqual([]);
    });

    it("deduplicates concurrent expiry redirects, allows explicit logout, and preserves post-login navigation", async () => {
      const auth = initAuth();
      vi.spyOn(auth, "isKeyPresent").mockResolvedValue(false);
      vi.spyOn(auth, "clearCookies").mockResolvedValue(undefined);
      const assignments = stubLocationRecordingHref("https://app.example.com/workspace");

      await Promise.all([auth.getToken(), auth.getUser(), auth.getPermissions()]);
      expect(assignments).toHaveLength(1);
      expect(new URL(assignments[0]).searchParams.get("continue")).toBe(
        "https://app.example.com/workspace",
      );

      // Expiry redirect must not suppress post-login redirectToSourcePage
      const loc = stubLocation("https://app.example.com/workspace");
      auth.redirectToSourcePage();
      expect(loc.replace).toHaveBeenCalledWith("https://app.example.com");

      // ON_LOGOUT deduplicates concurrent expiries but still fires on explicit logout()
      Auth.reset();
      const onLogout = vi.fn();
      const cbAuth = initAuth({ ON_LOGOUT: onLogout });
      vi.spyOn(cbAuth, "isKeyPresent").mockResolvedValue(false);
      const clearCookies = vi.spyOn(cbAuth, "clearCookies").mockResolvedValue(undefined);

      await Promise.all([cbAuth.getToken(), cbAuth.getUser()]);
      expect(onLogout).toHaveBeenCalledTimes(1);

      await cbAuth.logout();
      expect(onLogout).toHaveBeenCalledTimes(2);
      expect(clearCookies).toHaveBeenCalled();
    });

    it.each([
      ["base domain", "https://example.com/home", "https://example.com/home"],
      ["single-level subdomain", "https://user.example.com/home", "https://user.example.com/home"],
      ["deeper subdomain rejected", "https://deep.app.example.com/home", "https://app.example.com"],
      ["non-https scheme rejected", "http://app.example.com/home", "https://app.example.com"],
      [
        "embedded credentials rejected",
        "https://user:pass@app.example.com/home",
        "https://app.example.com",
      ],
      ["foreign domain rejected", "https://evil.com/phish", "https://app.example.com"],
      ["malformed URL rejected", "not-a-valid-url", "https://app.example.com"],
    ])("redirectToSourcePage validates continue URL (%s)", (_, continueUrl, expected) => {
      const auth = initAuth();
      const loc = stubLocation(
        `https://auth.example.com/login?continue=${encodeURIComponent(continueUrl)}`,
      );
      auth.redirectToSourcePage();
      expect(loc.replace).toHaveBeenCalledWith(expected);
    });

    it("redirectToSourcePage invokes ON_LOGIN callback when configured", () => {
      const onLogin = vi.fn();
      initAuth({ ON_LOGIN: onLogin }).redirectToSourcePage();
      expect(onLogin).toHaveBeenCalledTimes(1);
    });

    it("isLoggedIn redirects on valid/fallback continue, handles unauthenticated, native, and error states", async () => {
      const auth = initAuth();
      const getToken = vi.spyOn(auth, "getToken");

      getToken.mockResolvedValueOnce("valid-token");
      const validLoc = stubLocation(
        "https://auth.example.com/login?continue=https%3A%2F%2Fapp.example.com%2Fdashboard",
      );
      expect(await auth.isLoggedIn()).toBe(true);
      expect(validLoc.replace).toHaveBeenCalledWith("https://app.example.com/dashboard");

      getToken.mockResolvedValueOnce("valid-token");
      const evilLoc = stubLocation(
        "https://auth.example.com/login?continue=https%3A%2F%2Fevil.com%2Fphish",
      );
      expect(await auth.isLoggedIn()).toBe(true);
      expect(evilLoc.replace).toHaveBeenCalledWith("https://app.example.com");

      getToken.mockResolvedValueOnce(null);
      expect(await auth.isLoggedIn()).toBe(false);

      getToken.mockRejectedValueOnce(new Error("boom"));
      await expect(auth.isLoggedIn()).rejects.toThrow("Unable to check login status");

      Auth.reset();
      const nativeAuth = initAuth({ NATIVE_PLATFORM: true });
      vi.spyOn(nativeAuth, "getToken").mockResolvedValue("valid-token");
      const nativeLoc = stubLocation("https://auth.example.com/login");
      expect(await nativeAuth.isLoggedIn()).toBe(true);
      expect(nativeLoc.replace).not.toHaveBeenCalled();
    });

    // React Native has no `location`, so reading it at all throws there.
    describe("native, where location does not exist", () => {
      const nativeAuth = (stored: Record<string, string>) => {
        vi.stubGlobal("location", undefined);
        const store = new Map(Object.entries(stored));
        const auth = initAuth({
          NATIVE_PLATFORM: true,
          NATIVE_STORAGE: {
            getItem: async (key) => store.get(key) ?? null,
            setItem: async (key, value) => void store.set(key, value),
            removeItem: async (key) => void store.delete(key),
          },
        });
        return { auth, store };
      };

      it("isLoggedIn resolves true and keeps the credentials", async () => {
        const { auth, store } = nativeAuth({ token: "access", refresh: "refresh" });
        mockFetch({ ok: true, status: 200 });

        expect(await auth.isLoggedIn()).toBe(true);
        expect(Object.fromEntries(store)).toEqual({ token: "access", refresh: "refresh" });
      });

      it("login without ON_LOGIN resolves true and keeps the new credentials", async () => {
        const { auth, store } = nativeAuth({});
        mockFetch({
          ok: true,
          status: 200,
          json: async () => ({ access: "new-access", refresh: "new-refresh" }),
        });

        expect(await auth.login("user", "pass")).toBe(true);
        expect(Object.fromEntries(store)).toEqual({ token: "new-access", refresh: "new-refresh" });
      });
    });

    it("isLoggedIn redirects without calling ON_LOGIN, which belongs to an actual login", async () => {
      const onLogin = vi.fn();
      const auth = initAuth({ ON_LOGIN: onLogin });
      vi.spyOn(auth, "getToken").mockResolvedValue("valid-token");
      const loc = stubLocation("https://auth.example.com/login");

      expect(await auth.isLoggedIn()).toBe(true);
      expect(loc.replace).toHaveBeenCalledWith("https://app.example.com");
      expect(onLogin).not.toHaveBeenCalled();
    });

    it("isLoggedIn keeps the underlying error as the cause", async () => {
      const auth = initAuth();
      const failure = new Error("boom");
      vi.spyOn(auth, "getToken").mockRejectedValue(failure);

      await expect(auth.isLoggedIn()).rejects.toMatchObject({
        message: expect.stringContaining("Unable to check login status"),
        cause: failure,
      });
    });
  });

  // ── User info, retries & permissions ──────────────────────────────────────

  describe("getUser and retries", () => {
    function withStoredCredential(onLogout = vi.fn()) {
      const auth = initAuth({ ON_LOGOUT: onLogout });
      let storedToken: string | null = "alpha-access";
      vi.spyOn(auth, "isKeyPresent").mockImplementation(
        async (key) => key === "token" && !!storedToken,
      );
      vi.spyOn(auth, "getKeyValue").mockImplementation(async (key) =>
        key === "token" ? storedToken : null,
      );
      return {
        auth,
        onLogout,
        storeToken: (next: string | null) => {
          storedToken = next;
        },
      };
    }

    it.each([200, 401])(
      "discards a former account delayed %i response after replacement is verified",
      async (status) => {
        const { auth, onLogout, storeToken } = withStoredCredential();
        const clear = vi.spyOn(auth, "clearCookies");
        const started = deferred();
        const former = deferred<Response>();
        const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          if (String(input).endsWith(baseConfig.VERIFY_ENDPOINT))
            return new Response(null, { status: 200 });
          const bearer = new Headers(init?.headers).get("Authorization");
          if (bearer === "Bearer alpha-access") {
            started.resolve();
            return former.promise;
          }
          expect(bearer).toBe("Bearer beta-access");
          return Response.json({ id: 2, organization_id: 202 });
        });
        vi.stubGlobal("fetch", fetcher);

        const pending = auth.getUser();
        await started.promise;
        storeToken("beta-access");
        await expect(auth.getToken()).resolves.toBe("beta-access");
        await expect(auth.getUser()).resolves.toEqual({ id: 2, organization_id: 202 });

        former.resolve(Response.json({ id: 1, organization_id: 101 }, { status }));
        await expect(pending).resolves.toBeNull();
        expect(clear).not.toHaveBeenCalled();
        expect(onLogout).not.toHaveBeenCalled();
        await expect(auth.getUser()).resolves.toEqual({ id: 2, organization_id: 202 });
        expect(
          fetcher.mock.calls.filter(([url]) => String(url).endsWith("/auth/me/")),
        ).toHaveLength(2);
      },
    );

    it("discards a decoded body after a cookie hop before another verification", async () => {
      const { auth, storeToken } = withStoredCredential();
      const started = deferred();
      const body = deferred<{ id: number }>();
      mockFetch(new Response(null, { status: 200 }), {
        ok: true,
        json: () => {
          started.resolve();
          return body.promise;
        },
      });

      const pending = auth.getUser();
      await started.promise;
      storeToken("beta-access");
      body.resolve({ id: 1 });
      await expect(pending).resolves.toBeNull();
    });

    it("caches user within window, refetches after expiry or shared-storage token change", async () => {
      const { auth, storeToken } = withStoredCredential();
      let now = 10_000;
      vi.spyOn(Date, "now").mockImplementation(() => now);
      const fetcher = mockFetch(
        new Response(null, { status: 200 }),
        { ok: true, json: async () => ({ id: 1, username: "first" }) },
        new Response(null, { status: 200 }),
        { ok: true, json: async () => ({ id: 1, username: "refreshed" }) },
        new Response(null, { status: 200 }),
        { ok: true, json: async () => ({ id: 2, username: "second" }) },
      );

      await expect(auth.getUser()).resolves.toEqual({ id: 1, username: "first" });
      await expect(auth.getUser()).resolves.toEqual({ id: 1, username: "first" });
      expect(fetcher).toHaveBeenCalledTimes(2);

      now += 61_000;
      await expect(auth.getUser()).resolves.toEqual({ id: 1, username: "refreshed" });
      expect(fetcher).toHaveBeenCalledTimes(4);

      storeToken("beta-access");
      await expect(auth.getUser()).resolves.toEqual({ id: 2, username: "second" });
      expect(fetcher).toHaveBeenCalledTimes(6);
    });

    it("handles 403 without redirecting/retrying and 401 by clearing and redirecting once", async () => {
      const auth = initAuth();
      vi.spyOn(auth, "getToken").mockResolvedValue("valid-token");
      const redirect = vi.spyOn(auth, "redirectToLoginPage").mockReturnValue(undefined);
      const clearCookies = vi.spyOn(auth, "clearCookies").mockResolvedValue(undefined);

      const forbiddenFetch = vi.fn().mockResolvedValue({ ok: false, status: 403 });
      vi.stubGlobal("fetch", forbiddenFetch);
      expect(await auth.getUser()).toBeNull();
      expect(await auth.getPermissions()).toBeUndefined();
      expect(await auth.hasPermission("tag-view")).toBe(false);
      expect(redirect).not.toHaveBeenCalled();
      expect(clearCookies).not.toHaveBeenCalled();
      expect(forbiddenFetch).toHaveBeenCalledTimes(3); // 1 attempt per call, no retries

      const unauthFetch = mockFetch({ ok: false, status: 401 });
      await auth.getUser();
      expect(unauthFetch).toHaveBeenCalledTimes(1);
      expect(clearCookies).toHaveBeenCalledTimes(1);
      expect(redirect).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["500", async () => ({ ok: false, status: 500 })],
      ["408", async () => ({ ok: false, status: 408 })],
      [
        "network TypeError",
        async () => {
          throw new TypeError("temporary drop");
        },
      ],
    ])("retries transient %s failure and succeeds", async (_, firstAttempt) => {
      const auth = initAuth();
      vi.spyOn(auth, "getToken").mockResolvedValue("valid-token");
      const fetchMock = mockFetch(firstAttempt, { ok: true, json: async () => ({ id: 1 }) });

      expect(await auth.getUser()).toEqual({ id: 1 });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(retrySleep).toHaveBeenCalledTimes(1);
    });

    it("exhausts retries on repeated 503 or network error without redirecting, and skips retry on AbortError", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const auth = initAuth();
      vi.spyOn(auth, "getToken").mockResolvedValue("valid-token");
      const redirect = vi.spyOn(auth, "redirectToLoginPage").mockReturnValue(undefined);

      const srvFail = vi.fn().mockResolvedValue({ ok: false, status: 503 });
      vi.stubGlobal("fetch", srvFail);
      expect(await auth.getUser()).toBeNull();
      expect(srvFail).toHaveBeenCalledTimes(3);
      expect(redirect).not.toHaveBeenCalled();

      const netFail = vi.fn().mockRejectedValue(new TypeError("offline"));
      vi.stubGlobal("fetch", netFail);
      expect(await auth.getUser()).toBeUndefined();
      expect(netFail).toHaveBeenCalledTimes(3);

      const abortFail = vi
        .fn()
        .mockRejectedValue(Object.assign(new Error("aborted"), { name: "AbortError" }));
      vi.stubGlobal("fetch", abortFail);
      expect(await auth.getUser()).toBeUndefined();
      expect(abortFail).toHaveBeenCalledTimes(1);
    });

    it("retries on 429, honoring Retry-After seconds, capping at 2000ms, and falling back on invalid headers", async () => {
      const auth = initAuth();
      vi.spyOn(auth, "getToken").mockResolvedValue("valid-token");
      const resp429 = (retryAfter: string | null) => ({
        ok: false,
        status: 429,
        headers: new Headers(retryAfter ? { "Retry-After": retryAfter } : undefined),
      });

      mockFetch(resp429("1"), resp429("60"), { ok: true, json: async () => ({ id: 1 }) });
      expect(await auth.getUser()).toEqual({ id: 1 });
      expect(retrySleep).toHaveBeenNthCalledWith(1, 1000);
      expect(retrySleep).toHaveBeenNthCalledWith(2, 2000);

      Auth.reset();
      retrySleep.mockClear();
      const auth2 = initAuth();
      vi.spyOn(auth2, "getToken").mockResolvedValue("valid-token");
      mockFetch(resp429("not-a-number"), { ok: true, json: async () => ({ id: 2 }) });
      expect(await auth2.getUser()).toEqual({ id: 2 });
      const backoffDelay = retrySleep.mock.calls[0][0] as number;
      expect(backoffDelay).toBeGreaterThanOrEqual(125);
      expect(backoffDelay).toBeLessThanOrEqual(250);
    });
  });

  describe("isSessionError, permissions, and groups", () => {
    it("treats only 401 as a session error", () => {
      expect(isSessionError(401)).toBe(true);
      for (const status of [200, 403, 429, 500]) {
        expect(isSessionError(status)).toBe(false);
      }
    });

    it.each([
      [
        "deduped group permissions",
        {
          groups_detailed: {
            admin: { permissions: ["read", "write"] },
            viewer: { permissions: ["read"] },
          },
        },
        ["read", "write"],
      ],
      ["empty when absent", { id: 1 }, []],
      [
        "union of top-level and group permissions",
        {
          permissions: ["tag-view", "gateway-config-apply"],
          groups_detailed: { admin: { permissions: ["tag-edit", "tag-view"] } },
        },
        ["tag-view", "gateway-config-apply", "tag-edit"],
      ],
      [
        "legacy module.codename normalization",
        { permissions: ["Tags.tag-view", "haystack.read"] },
        ["tag-view", "read"],
      ],
    ])("getPermissions handles %s", async (_, user, expected) => {
      const auth = initAuth();
      vi.spyOn(auth, "getUser").mockResolvedValue(user);
      expect(await auth.getPermissions()).toEqual(expected);
    });

    it("hasPermission, hasAnyPermission, and hasAllPermissions reflect canonical permissions", async () => {
      const auth = initAuth();
      vi.spyOn(auth, "getUser").mockResolvedValue({ permissions: ["tag-view", "tag-edit"] });

      expect(await auth.hasPermission("tag-edit")).toBe(true);
      expect(await auth.hasPermission("tag-delete")).toBe(false);
      expect(await auth.hasAnyPermission(["nope", "tag-view"])).toBe(true);
      expect(await auth.hasAnyPermission(["nope"])).toBe(false);
      expect(await auth.hasAllPermissions(["tag-view", "tag-delete"])).toBe(false);
      expect(await auth.hasAllPermissions(["tag-view", "tag-edit"])).toBe(true);
    });

    it("getGroups returns group names, empty array when missing, and undefined when unauthenticated", async () => {
      const auth = initAuth();
      const getUser = vi.spyOn(auth, "getUser");

      getUser.mockResolvedValueOnce({ groups_detailed: { admin: {}, viewer: {} } });
      expect(await auth.getGroups()).toEqual(["admin", "viewer"]);

      getUser.mockResolvedValueOnce({ id: 1 });
      expect(await auth.getGroups()).toEqual([]);

      getUser.mockResolvedValueOnce(null);
      expect(await auth.getGroups()).toBeUndefined();
    });
  });
});
