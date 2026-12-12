import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BffAuth, type BffAuthConfig } from "../bff";

function createBff(overrides: Partial<BffAuthConfig> = {}) {
  return new BffAuth({
    baseUrl: "/bff",
    getCsrfToken: () => "csrf-token",
    ...overrides,
  });
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("BffAuth", () => {
  beforeEach(() => {
    vi.stubGlobal("location", {
      origin: "https://app.example.com",
      href: "https://app.example.com/dashboard?tab=1#top",
      assign: vi.fn(),
    });
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects cross-origin BFF endpoints and missing browser origin", () => {
    expect(() => createBff({ baseUrl: "https://auth.example.com" })).toThrow("same-origin");

    vi.stubGlobal("location", undefined);
    expect(() => createBff()).toThrow("browser origin");
  });

  it("enforces same-origin requests and sends CSRF only on unsafe methods", async () => {
    const getCsrfToken = vi.fn(async () => "async-csrf");
    vi.mocked(fetch).mockImplementation(async () => new Response(null, { status: 204 }));
    const auth = createBff({ getCsrfToken });

    await expect(auth.request("https://evil.example/api")).rejects.toThrow("same-origin");

    await auth.request("/bff/me");
    expect(getCsrfToken).not.toHaveBeenCalled();
    const getInit = vi.mocked(fetch).mock.calls[0][1] as RequestInit;
    expect(getInit.credentials).toBe("same-origin");
    expect((getInit.headers as Headers).get("X-CSRFToken")).toBeNull();

    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      await auth.request("/bff/items", { method });
      const init = vi.mocked(fetch).mock.calls.at(-1)?.[1] as RequestInit;
      expect(init.credentials).toBe("same-origin");
      expect((init.headers as Headers).get("X-CSRFToken")).toBe("async-csrf");
    }
    expect(getCsrfToken).toHaveBeenCalledTimes(4);
    expect("getToken" in auth).toBe(false);
  });

  it("handles authorization-code login navigation, default return_to, and open-redirect rejection", () => {
    const navigate = vi.fn();
    const auth = createBff({
      baseUrl: "/bff/auth/",
      authorizationEndpoint: "oauth/authorize",
      callbackEndpoint: "oauth/callback",
      navigate,
    });

    auth.startAuthorizationCodeLogin("/reports?period=week#chart");
    expect(navigate).toHaveBeenCalledWith(
      "https://app.example.com/bff/auth/oauth/authorize?return_to=%2Freports%3Fperiod%3Dweek%23chart",
    );
    expect(auth.getOAuthCallbackUrl().toString()).toBe(
      "https://app.example.com/bff/auth/oauth/callback",
    );

    const defaultAuth = createBff();
    defaultAuth.startAuthorizationCodeLogin();
    expect(globalThis.location.assign).toHaveBeenCalledWith(
      "https://app.example.com/bff/oauth/authorize?return_to=%2Fdashboard%3Ftab%3D1%23top",
    );

    expect(() => auth.getAuthorizationUrl("https://evil.example/steal")).toThrow("same-origin");
  });

  it("logs in via same-origin POST with JSON credentials and CSRF token", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }));
    const auth = createBff();

    await expect(auth.login("ada", "secret")).resolves.toBe(true);
    expect(fetch).toHaveBeenCalledWith(
      new URL("https://app.example.com/bff/login"),
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        body: JSON.stringify({ username: "ada", password: "secret" }),
      }),
    );
    const headers = (vi.mocked(fetch).mock.calls[0][1] as RequestInit).headers as Headers;
    expect(headers.get("X-CSRFToken")).toBe("csrf-token");
    expect(headers.get("Content-Type")).toBe("application/json");

    await expect(auth.login("ada", "wrong")).resolves.toBe(false);
  });

  it("loads the current user, returns null on 401, and throws on server error", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonResponse({ id: 7 }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(null, { status: 500 }));
    const auth = createBff();

    await expect(auth.getUser()).resolves.toEqual({ id: 7 });
    await expect(auth.getUser()).resolves.toBeNull();
    await expect(auth.getUser()).rejects.toThrow("BFF user request failed (500).");
  });

  it("bootstraps authenticated, unauthenticated, and race-expired sessions", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(jsonResponse({ id: 7, name: "Ada" }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }));
    const auth = createBff();

    await expect(auth.bootstrap()).resolves.toEqual({
      authenticated: true,
      user: { id: 7, name: "Ada" },
    });
    await expect(auth.bootstrap()).resolves.toEqual({ authenticated: false, user: null });
    await expect(auth.bootstrap()).resolves.toEqual({ authenticated: false, user: null });
    expect(fetch).toHaveBeenCalledTimes(5);
  });

  it("handles logout success, idempotent 401, and server failure", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(null, { status: 500 }));
    const auth = createBff();

    await expect(auth.logout()).resolves.toBeUndefined();
    await expect(auth.logout()).resolves.toBeUndefined();
    await expect(auth.logout()).rejects.toThrow("BFF logout failed (500).");

    const init = vi.mocked(fetch).mock.calls[0][1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    expect((init.headers as Headers).get("X-CSRFToken")).toBe("csrf-token");
  });
});
