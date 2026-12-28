import { describe, expect, it, vi } from "vitest";

import {
  createAsyncStorageLocaleStorage,
  createBrowserLocaleStorage,
  type EffectiveLocale,
  LocaleRuntime,
  type LocaleStorage,
} from "../index";

class MemoryStorage implements LocaleStorage {
  readonly values = new Map<string, string>();
  async getItem(key: string) {
    return this.values.get(key) ?? null;
  }
  async setItem(key: string, value: string) {
    this.values.set(key, value);
  }
  async removeItem(key: string) {
    this.values.delete(key);
  }
}

const identity = { userId: 7, organizationId: 42 };
const otherOrganization = { userId: 7, organizationId: 43 };
const locale: EffectiveLocale = {
  application: "cafm-v2-ui",
  requested_language: "en",
  resolved_language: "en",
  available_languages: ["en", "ar", "es"],
  revision: "revision-1",
  translations: { assets: { column: "Asset" } },
};

function response(status: number, body?: unknown, headers: Record<string, string> = {}): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    json: vi.fn(async () => body),
  } as unknown as Response;
}

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function gated<T>() {
  const started = deferred();
  const result = deferred<T>();
  return {
    started: started.promise,
    resolve: result.resolve,
    call: () => {
      started.resolve();
      return result.promise;
    },
  };
}

function localeFetch(etag?: string) {
  const headers: Record<string, string> = etag ? { ETag: etag } : {};
  return vi
    .fn<typeof fetch>()
    .mockImplementation(async (input) =>
      new URL(String(input)).pathname.endsWith("/effective/")
        ? response(200, locale, headers)
        : response(200),
    );
}

function platformToken(claims: Record<string, unknown>): string {
  const payload = Buffer.from(
    JSON.stringify({
      token_type: "access",
      auth_version: 1,
      username: "Équipe تقنية",
      ...claims,
    }),
  ).toString("base64url");
  return `eyJhbGciOiJIUzI1NiJ9.${payload}.fixture-signature`;
}

function createRuntime(
  storage = new MemoryStorage(),
  fetchMock = vi.fn<typeof fetch>(),
  overrides: Partial<ConstructorParameters<typeof LocaleRuntime>[0]> = {},
) {
  const runtime = new LocaleRuntime({
    apiBaseUrl: "https://users.example.com",
    application: "cafm-v2-ui",
    storage,
    getAccessToken: async () => "access-token",
    fetch: fetchMock,
    ...overrides,
  });
  return { runtime, storage, fetchMock };
}

describe("locale storage adapters", () => {
  it("adapts browser localStorage and fails fast when unavailable", async () => {
    const values = new Map<string, string>();
    const storage = createBrowserLocaleStorage({
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: (key) => values.delete(key),
    });
    await storage.setItem("locale-test", "value");
    expect(await storage.getItem("locale-test")).toBe("value");
    await storage.removeItem("locale-test");
    expect(await storage.getItem("locale-test")).toBeNull();

    vi.stubGlobal("localStorage", undefined);
    try {
      expect(() => createBrowserLocaleStorage()).toThrow("localStorage is unavailable");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("passes through an AsyncStorage-compatible adapter directly", () => {
    const native = new MemoryStorage();
    expect(createAsyncStorageLocaleStorage(native)).toBe(native);
  });
});

describe("LocaleRuntime", () => {
  it("binds global fetch to globalThis when no custom fetch is supplied", async () => {
    const fetchOnWindow = vi.fn(function (this: unknown, input: RequestInfo | URL) {
      if (this !== globalThis) throw new TypeError("Illegal invocation");
      const path = new URL(String(input)).pathname;
      return Promise.resolve(response(200, path.endsWith("/effective/") ? locale : undefined));
    });
    vi.stubGlobal("fetch", fetchOnWindow);
    try {
      const runtime = new LocaleRuntime({
        apiBaseUrl: "https://users.example.com",
        application: "cafm-v2-ui",
        storage: new MemoryStorage(),
        getAccessToken: async () => "access-token",
      });
      await expect(runtime.checkHealth()).resolves.toBe(true);
      await expect(runtime.refreshEffective(identity, "en")).resolves.toMatchObject({ locale });
      await expect(runtime.setPreferredLanguage(identity, "ru")).resolves.toBe(true);
      expect(fetchOnWindow).toHaveBeenCalledWith(
        "https://users.example.com/auth/me/language/",
        expect.objectContaining({ method: "PATCH", body: '{"preferred_language":"ru"}' }),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each([
    ["empty apiBaseUrl", { apiBaseUrl: "" }, "required"],
    ["invalid application slug", { application: "Invalid App!" }, "lowercase slug"],
    ["non-positive maxCacheEntries", { maxCacheEntries: 0 }, "positive integer"],
    ["fractional maxCacheEntries", { maxCacheEntries: 1.5 }, "positive integer"],
    ["unparseable fallbackLanguage", { fallbackLanguage: "not a locale" }, "invalid language"],
  ])("rejects invalid config (%s) at construction", (_, overrides, expected) => {
    expect(() => createRuntime(new MemoryStorage(), vi.fn<typeof fetch>(), overrides)).toThrow(
      expected,
    );
  });

  it("rejects construction when global fetch is unavailable", () => {
    vi.stubGlobal("fetch", undefined);
    try {
      expect(
        () =>
          new LocaleRuntime({
            apiBaseUrl: "https://users.example.com",
            application: "cafm-v2-ui",
            storage: new MemoryStorage(),
            getAccessToken: async () => null,
          }),
      ).toThrow("fetch is unavailable");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("degrades unparseable read languages to fallback, reports once up to cap, and rejects writes", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { runtime: defaultRuntime } = createRuntime();
    await expect(defaultRuntime.hydrate(identity, "not a locale")).resolves.toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("invalid language code"));
    warn.mockRestore();
    await expect(defaultRuntime.setPreferredLanguage(identity, "not a locale")).rejects.toThrow(
      "invalid language",
    );

    const onInvalidLanguage = vi.fn();
    const { runtime } = createRuntime(new MemoryStorage(), vi.fn<typeof fetch>(), {
      fallbackLanguage: "ar",
      onInvalidLanguage,
    });
    await runtime.hydrate(identity, "not a locale");
    await runtime.hydrate(identity, "not a locale");
    await runtime.hydrate(identity, "also bad!");
    expect(onInvalidLanguage).toHaveBeenCalledTimes(2);
    expect(onInvalidLanguage).toHaveBeenNthCalledWith(1, "not a locale", "ar");
    expect(onInvalidLanguage).toHaveBeenNthCalledWith(2, "also bad!", "ar");

    // Cap at 32 distinct values so high-cardinality callers cannot grow the set forever.
    onInvalidLanguage.mockClear();
    const { runtime: capped } = createRuntime(new MemoryStorage(), vi.fn<typeof fetch>(), {
      onInvalidLanguage,
    });
    for (let i = 0; i < 40; i += 1) {
      await capped.hydrate(identity, `bad language ${i}!`);
    }
    expect(onInvalidLanguage).toHaveBeenCalledTimes(40);
    await capped.hydrate(identity, "bad language 39!");
    expect(onInvalidLanguage).toHaveBeenCalledTimes(40);
  });

  it.each([
    ["default base and endpoint", {}, "https://users.example.com/healthz/"],
    [
      "path-prefixed base URL",
      { apiBaseUrl: "https://host.example.com/user-api" },
      "https://host.example.com/user-api/healthz/",
    ],
    [
      "trailing slash added to override",
      { healthEndpoint: "/healthz" },
      "https://users.example.com/healthz/",
    ],
    [
      "trailing slash before query string",
      { healthEndpoint: "healthz?probe=1" },
      "https://users.example.com/healthz/?probe=1",
    ],
  ])(
    "resolves health URL cleanly (%s) and omits credentials",
    async (_, overrides, expectedUrl) => {
      const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(response(200));
      const { runtime } = createRuntime(new MemoryStorage(), fetchMock, overrides);
      await expect(runtime.checkHealth()).resolves.toBe(true);
      expect(fetchMock).toHaveBeenCalledWith(expectedUrl, { method: "GET", credentials: "omit" });
    },
  );

  it("returns false from checkHealth on HTTP failure or network error", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(500))
      .mockRejectedValueOnce(new TypeError("offline"));
    const { runtime } = createRuntime(new MemoryStorage(), fetchMock);
    await expect(runtime.checkHealth()).resolves.toBe(false);
    await expect(runtime.checkHealth()).resolves.toBe(false);
  });

  it("fetches, persists, hydrates, and revalidates with If-None-Match on 304", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(200))
      .mockResolvedValueOnce(response(200, locale, { ETag: '"revision-1"' }))
      .mockResolvedValueOnce(response(200))
      .mockResolvedValueOnce(response(304));
    const { runtime } = createRuntime(new MemoryStorage(), fetchMock);

    await expect(runtime.refreshEffective(identity, "en")).resolves.toEqual({
      locale,
      source: "network",
      notModified: false,
    });
    await expect(runtime.hydrate(identity, "en")).resolves.toMatchObject({
      userId: "7",
      organizationId: "42",
      etag: '"revision-1"',
      locale,
    });
    expect(fetchMock.mock.calls[1]?.[1]?.headers).toMatchObject({
      Authorization: "Bearer access-token",
    });
    expect(fetchMock.mock.calls[1]?.[0].toString()).toContain("application=cafm-v2-ui");

    await expect(runtime.refreshEffective(identity, "en")).resolves.toEqual({
      locale,
      source: "cache",
      notModified: true,
    });
    expect(fetchMock.mock.calls[3]?.[1]?.headers).toMatchObject({
      "If-None-Match": '"revision-1"',
    });
  });

  it.each([
    ["health 503", "health", () => Promise.resolve(response(503))],
    ["effective 503", "effective", () => Promise.resolve(response(503))],
    ["effective 408", "effective", () => Promise.resolve(response(408))],
    ["effective 429", "effective", () => Promise.resolve(response(429))],
    ["effective network error", "effective", () => Promise.reject(new TypeError("offline"))],
  ] as const)("falls back to exact cache on transient failure (%s)", async (_, stage, fail) => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(200))
      .mockResolvedValueOnce(response(200, locale));
    if (stage === "effective") fetchMock.mockResolvedValueOnce(response(200));
    fetchMock.mockImplementationOnce(fail);
    const { runtime } = createRuntime(new MemoryStorage(), fetchMock);
    await runtime.refreshEffective(identity, "en");
    await expect(runtime.refreshEffective(identity, "en")).resolves.toEqual({
      locale,
      source: "cache",
      notModified: false,
    });
  });

  it("throws when unhealthy without cache or when access token is missing", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(response(503));
    const { runtime } = createRuntime(new MemoryStorage(), fetchMock);
    await expect(runtime.refreshEffective(identity, "en")).rejects.toThrow("unavailable");

    const { runtime: unauthed } = createRuntime(
      new MemoryStorage(),
      vi.fn<typeof fetch>().mockResolvedValue(response(200)),
      { getAccessToken: async () => null },
    );
    await expect(unauthed.refreshEffective(identity, "en")).rejects.toThrow(
      "authentication is required",
    );
  });

  it.each([
    ["401 auth failure", () => Promise.resolve(response(401)), "401"],
    [
      "malformed payload",
      () => Promise.resolve(response(200, { ...locale, translations: ["unsafe"] })),
      "invalid effective locale",
    ],
    [
      "AbortError",
      () => Promise.reject(Object.assign(new Error("aborted"), { name: "AbortError" })),
      "aborted",
    ],
    ["SyntaxError", () => Promise.reject(new SyntaxError("bad json")), "bad json"],
  ] as const)(
    "does not serve stale cache on non-transient failure (%s)",
    async (_, fail, expected) => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(response(200))
        .mockResolvedValueOnce(response(200, locale))
        .mockResolvedValueOnce(response(200))
        .mockImplementationOnce(fail);
      const { runtime } = createRuntime(new MemoryStorage(), fetchMock);
      await runtime.refreshEffective(identity, "en");
      await expect(runtime.refreshEffective(identity, "en")).rejects.toThrow(expected);
    },
  );

  it("fails closed for another user, organization, app, or language, and purges corrupt/tampered entries", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(200))
      .mockResolvedValueOnce(response(200, locale));
    const storage = new MemoryStorage();
    const { runtime } = createRuntime(storage, fetchMock);
    await runtime.refreshEffective(identity, "en");

    await expect(runtime.hydrate({ userId: 8, organizationId: 42 }, "en")).resolves.toBeNull();
    await expect(runtime.hydrate(otherOrganization, "en")).resolves.toBeNull();
    await expect(runtime.hydrate(identity, "ar")).resolves.toBeNull();
    const otherApp = createRuntime(storage, vi.fn<typeof fetch>(), {
      application: "viz-ui",
    }).runtime;
    await expect(otherApp.hydrate(identity, "en")).resolves.toBeNull();

    const key = "envoy-ts-auth:locale:v1:cache:7:42:https%3A%2F%2Fusers.example.com:cafm-v2-ui:en";
    for (const badValue of [
      "not-json",
      JSON.stringify({
        schemaVersion: 1,
        apiOrigin: "https://users.example.com",
        application: "cafm-v2-ui",
        userId: "8",
        organizationId: "42",
        language: "en",
        etag: null,
        fetchedAt: 1,
        locale,
      }),
      JSON.stringify({
        schemaVersion: 2,
        apiOrigin: "https://users.example.com",
        application: "cafm-v2-ui",
        userId: "7",
        organizationId: "42",
        language: "en",
        etag: null,
        fetchedAt: 1,
        locale,
      }),
    ]) {
      storage.values.set(key, badValue);
      await expect(runtime.hydrate(identity, "en")).resolves.toBeNull();
      expect(storage.values.has(key)).toBe(false);
    }
  });

  it("bounds cache entries by least-recent access", async () => {
    let clock = 0;
    const fetchMock = vi.fn<typeof fetch>();
    for (const lang of ["en", "ar", "es"]) {
      fetchMock
        .mockResolvedValueOnce(response(200))
        .mockResolvedValueOnce(response(200, { ...locale, requested_language: lang }));
    }
    const { runtime } = createRuntime(new MemoryStorage(), fetchMock, {
      maxCacheEntries: 2,
      now: () => ++clock,
    });
    await runtime.refreshEffective(identity, "en");
    await runtime.refreshEffective(identity, "ar");
    await runtime.refreshEffective(identity, "es");
    await expect(runtime.hydrate(identity, "en")).resolves.toBeNull();
    await expect(runtime.hydrate(identity, "ar")).resolves.not.toBeNull();
    await expect(runtime.hydrate(identity, "es")).resolves.not.toBeNull();
  });

  it("deduplicates concurrent effective requests", async () => {
    const health = deferred<Response>();
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(health.promise)
      .mockResolvedValueOnce(response(200, locale));
    const { runtime } = createRuntime(new MemoryStorage(), fetchMock);
    const first = runtime.refreshEffective(identity, "en");
    const second = runtime.refreshEffective(identity, "en");
    health.resolve(response(200));
    expect(await first).toEqual(await second);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("rejects an in-flight response after the token changes", async () => {
    const pendingLocale = gated<Response>();
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(200))
      .mockImplementationOnce(pendingLocale.call);
    const { runtime } = createRuntime(new MemoryStorage(), fetchMock);
    const refresh = runtime.refreshEffective(identity, "en");
    await pendingLocale.started;
    runtime.notifyTokenChanged();
    pendingLocale.resolve(response(200, locale));
    await expect(refresh).rejects.toThrow("session changed");
    await expect(runtime.hydrate(identity, "en")).resolves.toBeNull();
  });

  it.each(["health", "token"] as const)(
    "does not send an earlier organization's ETag with a new token after waiting for %s",
    async (stage) => {
      let bearer = "alpha-token";
      const alphaEtag = '"alpha-v1"';
      const fetchMock = localeFetch(alphaEtag);
      const getAccessToken = vi.fn(async () => bearer);
      const { runtime } = createRuntime(new MemoryStorage(), fetchMock, { getAccessToken });
      await runtime.refreshEffective(identity, "en");
      fetchMock.mockClear();
      getAccessToken.mockClear();

      const gate = gated<Response | string>();
      if (stage === "health")
        fetchMock.mockImplementationOnce(gate.call as () => Promise<Response>);
      else getAccessToken.mockImplementationOnce(gate.call as () => Promise<string>);

      const oldRequest = runtime.refreshEffective(identity, "en");
      await gate.started;

      runtime.setActiveIdentity(otherOrganization);
      bearer = "beta-token";
      gate.resolve(stage === "health" ? response(200) : bearer);
      await expect(oldRequest).rejects.toThrow("session changed");

      expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("/effective/"))).toEqual(
        [],
      );
      if (stage === "health") expect(getAccessToken).not.toHaveBeenCalled();
      await expect(runtime.hydrate(identity, "en")).resolves.toMatchObject({ etag: alphaEtag });
    },
  );

  it("keeps a standalone preference written as the token changes for later reconciliation", async () => {
    const { runtime, storage, fetchMock } = createRuntime();
    const diskWrite = gated<void>();
    vi.spyOn(storage, "setItem").mockImplementationOnce(async (key, value) => {
      await diskWrite.call();
      storage.values.set(key, value);
    });
    const pending = runtime.setPreferredLanguage(identity, "ar");
    await diskWrite.started;

    runtime.notifyTokenChanged();
    diskWrite.resolve();
    await expect(pending).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(storage.values.get("envoy-ts-auth:locale:v1:pending:7:42")).toContain('"language":"ar"');
  });

  it.each([
    ["organization", otherOrganization],
    ["user", { userId: 8, organizationId: 42 }],
  ] as const)(
    "blocks an unsignaled platform token %s change before an effective request",
    async (_, nextIdentity) => {
      let bearer = platformToken({ user_id: 7, organization_id: 42 });
      const nextToken = platformToken({
        user_id: nextIdentity.userId,
        organization_id: nextIdentity.organizationId,
      });
      const fetchMock = localeFetch('"alpha-v1"');
      const { runtime } = createRuntime(new MemoryStorage(), fetchMock, {
        getAccessToken: async () => bearer,
      });
      await runtime.refreshEffective(identity, "en");
      fetchMock.mockClear();

      bearer = nextToken;
      await expect(runtime.refreshEffective(identity, "en")).rejects.toThrow("session changed");
      expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("/effective/"))).toEqual(
        [],
      );
      await expect(runtime.hydrate(identity, "en")).resolves.toMatchObject({ etag: '"alpha-v1"' });
      await expect(runtime.refreshEffective(nextIdentity, "en")).resolves.toMatchObject({ locale });
      const nextHeaders = new Headers(fetchMock.mock.calls.at(-1)?.[1]?.headers);
      expect(nextHeaders.get("Authorization")).toBe(`Bearer ${nextToken}`);
      expect(nextHeaders.get("If-None-Match")).toBeNull();
    },
  );

  it("keeps a preference pending when a platform bearer changes before notification", async () => {
    const alphaToken = platformToken({ user_id: 7, organization_id: 42 });
    let bearer = platformToken({ user_id: 7, organization_id: 43 });
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(response(200));
    const { runtime, storage } = createRuntime(new MemoryStorage(), fetchMock, {
      getAccessToken: async () => bearer,
    });
    await expect(runtime.setPreferredLanguage(identity, "fr")).resolves.toBe(false);
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "PATCH")).toEqual([]);
    expect(storage.values.get("envoy-ts-auth:locale:v1:pending:7:42")).toContain('"language":"fr"');

    bearer = alphaToken;
    await expect(runtime.reconcilePendingLanguage(identity)).resolves.toBe(true);
    expect(fetchMock).toHaveBeenLastCalledWith(
      "https://users.example.com/auth/me/language/",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: `Bearer ${alphaToken}` }),
        body: '{"preferred_language":"fr"}',
      }),
    );
  });

  it("normalizes a matching platform token scope, including organization zero", async () => {
    const firstParty = platformToken({ user_id: "7", organization_id: 0 });
    const { runtime } = createRuntime(new MemoryStorage(), localeFetch(), {
      getAccessToken: async () => firstParty,
    });
    const platformScope = { userId: 7, organizationId: "0" };
    await expect(runtime.refreshEffective(platformScope, "en")).resolves.toMatchObject({ locale });
    await expect(runtime.setPreferredLanguage(platformScope, "ar")).resolves.toBe(true);
  });

  it.each([
    ["opaque token", "opaque-credential"],
    ["unparseable compact token", "header.invalid-payload.signature"],
    ["missing organization", platformToken({ user_id: 99 })],
    ["missing user", platformToken({ organization_id: 99 })],
    ["non-scalar organization", platformToken({ user_id: 99, organization_id: { id: 99 } })],
    [
      "different token type",
      platformToken({ token_type: "other", user_id: 99, organization_id: 99 }),
    ],
    [
      "missing platform auth version",
      platformToken({ auth_version: undefined, user_id: 99, organization_id: 99 }),
    ],
  ])("keeps transport compatible with a %s", async (_, bearer) => {
    const fetchMock = localeFetch();
    const { runtime } = createRuntime(new MemoryStorage(), fetchMock, {
      getAccessToken: async () => bearer,
    });
    await expect(runtime.refreshEffective(identity, "en")).resolves.toMatchObject({ locale });
    await expect(runtime.setPreferredLanguage(identity, "ar")).resolves.toBe(true);
    expect(fetchMock).toHaveBeenLastCalledWith(
      "https://users.example.com/auth/me/language/",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: `Bearer ${bearer}` }),
      }),
    );
  });

  it.each(["health", "token"] as const)(
    "keeps the earlier organization's pending choice when its replay waits for %s",
    async (stage) => {
      let bearer = "alpha-token";
      const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(response(200));
      const getAccessToken = vi.fn(async () => bearer);
      const { runtime, storage } = createRuntime(new MemoryStorage(), fetchMock, {
        getAccessToken,
      });
      runtime.setActiveIdentity(identity);
      fetchMock.mockResolvedValueOnce(response(503));
      await expect(runtime.setPreferredLanguage(identity, "ar")).resolves.toBe(false);
      fetchMock.mockClear();

      const gate = gated<Response | string>();
      if (stage === "health")
        fetchMock.mockImplementationOnce(gate.call as () => Promise<Response>);
      else getAccessToken.mockImplementationOnce(gate.call as () => Promise<string>);

      const oldRequest = runtime.reconcilePendingLanguage(identity);
      await gate.started;

      runtime.setActiveIdentity(otherOrganization);
      bearer = "beta-token";
      gate.resolve(stage === "health" ? response(200) : bearer);
      await expect(oldRequest).resolves.toBe(false);
      expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "PATCH")).toEqual([]);
      expect(storage.values.get("envoy-ts-auth:locale:v1:pending:7:42")).toContain(
        '"language":"ar"',
      );

      await expect(runtime.reconcilePendingLanguage(identity)).resolves.toBe(false);
      runtime.setActiveIdentity(identity);
      bearer = "alpha-token";
      await expect(runtime.reconcilePendingLanguage(identity)).resolves.toBe(true);
      expect(fetchMock).toHaveBeenLastCalledWith(
        "https://users.example.com/auth/me/language/",
        expect.objectContaining({
          headers: expect.objectContaining({ Authorization: "Bearer alpha-token" }),
          body: '{"preferred_language":"ar"}',
        }),
      );
    },
  );

  it("invalidates old requests immediately during logout and keeps a newly active identity", async () => {
    const { runtime, storage, fetchMock } = createRuntime();
    fetchMock
      .mockResolvedValueOnce(response(200))
      .mockResolvedValueOnce(response(200, locale, { ETag: '"alpha-v1"' }));
    await runtime.refreshEffective(identity, "en");
    fetchMock.mockClear();

    const health = gated<Response>();
    fetchMock.mockImplementationOnce(health.call).mockResolvedValue(response(200, locale));
    const previousRequest = runtime.refreshEffective(identity, "en");
    await health.started;

    const indexRead = gated<string | null>();
    vi.spyOn(storage, "getItem").mockImplementationOnce((key) => {
      expect(key).toBe("envoy-ts-auth:locale:v1:index");
      return indexRead.call();
    });
    const eviction = runtime.handleLogout();
    await indexRead.started;
    health.resolve(response(200));
    await expect(previousRequest).rejects.toThrow("session changed");

    const betaResponse = gated<Response>();
    fetchMock.mockResolvedValueOnce(response(200)).mockImplementationOnce((input) => {
      expect(String(input)).toContain("/effective/");
      return betaResponse.call();
    });
    const resumed = runtime.refreshEffective(otherOrganization, "en");
    await betaResponse.started;
    indexRead.resolve(storage.values.get("envoy-ts-auth:locale:v1:index") ?? null);
    await eviction;
    betaResponse.resolve(response(200, locale, { ETag: '"beta-v1"' }));

    await expect(resumed).resolves.toEqual({ locale, source: "network", notModified: false });
    await expect(runtime.hydrate(identity, "en")).resolves.toBeNull();
    await expect(runtime.hydrate(otherOrganization, "en")).resolves.toMatchObject({
      etag: '"beta-v1"',
    });
  });

  it("stores offline choices, reconciles only the latest, and preserves pending on failures", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(503))
      .mockResolvedValueOnce(response(503))
      .mockResolvedValueOnce(response(200))
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(response(200))
      .mockResolvedValueOnce(response(500))
      .mockResolvedValueOnce(response(200))
      .mockResolvedValueOnce(response(200));
    const storage = new MemoryStorage();
    const { runtime } = createRuntime(storage, fetchMock);

    await expect(runtime.setPreferredLanguage(identity, "ar")).resolves.toBe(false);
    await expect(runtime.setPreferredLanguage(identity, "es")).resolves.toBe(false);
    await expect(runtime.reconcilePendingLanguage(identity)).resolves.toBe(false);
    await expect(runtime.reconcilePendingLanguage(identity)).resolves.toBe(false);
    expect([...storage.values.keys()].some((key) => key.includes(":pending:"))).toBe(true);

    await expect(runtime.reconcilePendingLanguage(identity)).resolves.toBe(true);
    expect(fetchMock.mock.calls.at(-1)?.[1]?.body).toBe(
      JSON.stringify({ preferred_language: "es" }),
    );
    for (const [, init] of fetchMock.mock.calls) {
      expect(init).toMatchObject({ credentials: "omit" });
    }
    expect([...storage.values.keys()].some((key) => key.includes(":pending:"))).toBe(false);
  });

  it("serializes concurrent preference changes and deduplicates concurrent replays", async () => {
    const firstPatch = gated<Response>();
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(200))
      .mockImplementationOnce(firstPatch.call)
      .mockResolvedValueOnce(response(200))
      .mockResolvedValueOnce(response(200));
    const { runtime } = createRuntime(new MemoryStorage(), fetchMock);
    const arabic = runtime.setPreferredLanguage(identity, "ar");
    await firstPatch.started;
    const spanish = runtime.setPreferredLanguage(identity, "es");
    const dedupedReplay = runtime.reconcilePendingLanguage(identity);
    firstPatch.resolve(response(200));
    await expect(Promise.all([arabic, spanish, dedupedReplay])).resolves.toEqual([
      true,
      true,
      true,
    ]);
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ preferred_language: "ar" }));
    expect(fetchMock.mock.calls[3]?.[1]?.body).toBe(JSON.stringify({ preferred_language: "es" }));
  });

  it("returns true immediately when no pending preference exists and removes corrupt pending data", async () => {
    const storage = new MemoryStorage();
    const fetchMock = vi.fn<typeof fetch>();
    const { runtime } = createRuntime(storage, fetchMock);

    await expect(runtime.reconcilePendingLanguage(identity)).resolves.toBe(true);

    const pendingKey = "envoy-ts-auth:locale:v1:pending:7:42";
    for (const bad of [
      "not-json",
      JSON.stringify({
        schemaVersion: 1,
        userId: "8",
        organizationId: "42",
        language: "ar",
        updatedAt: 1,
      }),
    ]) {
      storage.values.set(pendingKey, bad);
      await expect(runtime.reconcilePendingLanguage(identity)).resolves.toBe(true);
      expect(storage.values.has(pendingKey)).toBe(false);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("clears only the targeted identity on clearIdentity and handleLogout", async () => {
    const storage = new MemoryStorage();
    const { runtime } = createRuntime(storage, localeFetch());
    const other = { userId: 8, organizationId: 42 };
    await runtime.refreshEffective(identity, "en");
    await runtime.refreshEffective(other, "en");
    storage.values.set("envoy-ts-auth:locale:v1:pending:7:42", "{}");

    await runtime.clearIdentity(identity);
    await expect(runtime.hydrate(identity, "en")).resolves.toBeNull();
    expect(storage.values.has("envoy-ts-auth:locale:v1:pending:7:42")).toBe(false);
    await expect(runtime.hydrate(other, "en")).resolves.not.toBeNull();

    await runtime.refreshEffective(identity, "en");
    runtime.notifyTokenChanged();
    await runtime.handleLogout(identity);
    await expect(runtime.hydrate(identity, "en")).resolves.toBeNull();
    await expect(runtime.hydrate(other, "en")).resolves.not.toBeNull();
  });

  it("fetches anonymous universal-login locales with optional header context, deduplication, and HTTP errors", async () => {
    const universal = { ...locale, application: "universal-login" };
    const pending = deferred<Response>();
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce(response(200, universal))
      .mockResolvedValueOnce(response(500));
    const { runtime } = createRuntime(new MemoryStorage(), fetchMock, {
      application: "universal-login",
    });

    const first = runtime.fetchAnonymousEffective("ar", "opaque-context");
    const second = runtime.fetchAnonymousEffective("ar", "opaque-context");
    pending.resolve(response(200, universal));
    expect(await first).toEqual(universal);
    expect(await second).toEqual(universal);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url?.toString()).toContain("language=ar");
    expect(url?.toString()).not.toContain("opaque-context");
    expect(init?.headers).toMatchObject({ "X-Locale-Context": "opaque-context" });

    await expect(runtime.fetchAnonymousEffective("en")).resolves.toEqual(universal);
    expect(fetchMock.mock.calls[1]?.[1]?.headers).not.toHaveProperty("X-Locale-Context");

    await expect(runtime.fetchAnonymousEffective("es")).rejects.toThrow("500");
  });
});
