import AsyncStorage from "@react-native-async-storage/async-storage";
import { ERROR_MESSAGES, REDIRECT_DESTINATION_URL } from "./conf/settings";
import Cookies = require("js-cookie");
export { BffAuth, type BffAuthConfig, type BffSession } from "./bff";

/**
 * Options for {@link fetchIdempotentWithRetry}.
 * @internal
 */
type RetryOptions = {
  /** Extra attempts after the first, default 2 (3 attempts total). */
  maxRetries?: number;
  /** Base delay (ms) for exponential backoff, default 250. */
  baseDelayMs?: number;
  /** Backoff/Retry-After cap (ms), default 2000. */
  maxDelayMs?: number;
  /** Injectable sleep, defaults to a `setTimeout`-based implementation. */
  sleep?: (ms: number) => Promise<void>;
};

let defaultRetrySleep: (ms: number) => Promise<void> = (ms) =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Test-only hook that swaps the default `setTimeout`-based sleep used by {@link fetchIdempotentWithRetry}, so tests skip real backoff delays.
 * @internal
 */
export function __setDefaultRetrySleepForTests(
  sleep: (ms: number) => Promise<void>,
) {
  defaultRetrySleep = sleep;
}

const RETRYABLE_STATUSES = new Set([429, 408]);

function isRetryableStatus(status: number): boolean {
  return RETRYABLE_STATUSES.has(status) || (status >= 500 && status <= 599);
}

function computeBackoffDelay(
  attempt: number,
  baseDelayMs: number,
  maxDelayMs: number,
): number {
  const exponential = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
  return exponential * (0.5 + Math.random() * 0.5);
}

/**
 * Parses a `Retry-After` header (seconds form only) into milliseconds, or null so callers fall back to the computed backoff delay.
 * @internal
 */
function parseRetryAfterMs(response: Response): number | null {
  const header = response.headers?.get?.("Retry-After");
  if (!header) return null;
  const seconds = Number(header);
  return Number.isFinite(seconds) ? seconds * 1000 : null;
}

/**
 * Fetch wrapper with jittered-exponential-backoff retries for transient failures, only call it for idempotent GET/HEAD/OPTIONS requests, never POST/PUT/PATCH/DELETE.
 * @internal
 */
async function fetchIdempotentWithRetry(
  input: RequestInfo | URL,
  init: RequestInit,
  opts?: RetryOptions,
): Promise<Response> {
  const maxRetries = opts?.maxRetries ?? 2;
  const baseDelayMs = opts?.baseDelayMs ?? 250;
  const maxDelayMs = opts?.maxDelayMs ?? 2000;
  const sleep = opts?.sleep ?? defaultRetrySleep;

  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(input, init);
      if (response.ok || !isRetryableStatus(response.status)) {
        return response;
      }
      if (attempt >= maxRetries) {
        return response;
      }
      const retryAfterMs =
        response.status === 429 ? parseRetryAfterMs(response) : null;
      const delay =
        retryAfterMs !== null
          ? Math.min(retryAfterMs, maxDelayMs)
          : computeBackoffDelay(attempt, baseDelayMs, maxDelayMs);
      await sleep(delay);
    } catch (error: unknown) {
      if (error instanceof Error && error.name === "AbortError") {
        throw error;
      }
      if (attempt >= maxRetries) {
        throw error;
      }
      await sleep(computeBackoffDelay(attempt, baseDelayMs, maxDelayMs));
    }
  }
}

/**
 * Key-value pair for storage operations (cookie or AsyncStorage), used by {@link Auth.setKeyValue}.
 * @category Types
 */
export type KeyVal = { key: string; value: string; maxAge?: string };

/**
 * Where a native app keeps the access and refresh tokens, see {@link AuthConfig.NATIVE_STORAGE}.
 * AsyncStorage satisfies it; so does a small wrapper around a Keychain/Keystore store such as
 * `expo-secure-store` (`getItemAsync`, `setItemAsync`, `deleteItemAsync`).
 * @category Types
 */
export type NativeTokenStorage = {
  /** Returns the stored value, or `null`/`undefined` when the key is absent. */
  getItem(key: string): Promise<string | null | undefined>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

/** Shape of an error object returned from an API response. */
type ErrorHandler = {
  response: {
    status: number;
    data: {
      messages: string[];
    };
  };
};

/**
 * Where a browser keeps its session, see {@link AuthConfig.BROWSER_SESSION_MODE}.
 * @category Types
 */
export type BrowserSessionMode = "legacy-shared-cookie" | "host-session" | "bff-only";

/** Header user-management requires on host-session requests; a custom header makes the browser preflight them. */
const HOST_SESSION_HEADER = "X-Netix-Session";
/**
 * This origin's `localStorage` key for the access token in `host-session` mode, for code that handles it
 * synchronously, such as a sign-in page that receives the token itself. It never holds a refresh token.
 * @category Auth
 */
export const HOST_SESSION_ACCESS_KEY = "nx_access";
const DEFAULT_SESSION_TOKEN_ENDPOINT = "/auth/session/token/";
const DEFAULT_SESSION_LOGOUT_ENDPOINT = "/auth/session/logout/";

type HostSessionReviveResult = string | { status: number | string; message?: string };

/** Used when `localStorage` throws (storage disabled): the session then lasts as long as the page. */
const memoryStorage = new Map<string, string>();

function readOriginStorage(key: string): string | null {
  try {
    return globalThis.localStorage.getItem(key);
  } catch {
    return memoryStorage.get(key) ?? null;
  }
}

function writeOriginStorage(key: string, value: string) {
  try {
    globalThis.localStorage.setItem(key, value);
  } catch {
    memoryStorage.set(key, value);
  }
}

function removeOriginStorage(key: string) {
  memoryStorage.delete(key);
  try {
    globalThis.localStorage.removeItem(key);
  } catch {
    /* storage disabled: the memory copy is already gone */
  }
}

/**
 * Configuration object for authentication.
 * @category Types
 */
export type AuthConfig = {
  /** Token cookie time-to-live (in seconds) */
  COOKIE_TOKEN_TTL: string;
  /** Refresh token cookie time-to-live (in seconds) */
  COOKIE_REFRESH_TTL: string;
  /**
   * Whether the session cookies carry `Secure` (and with it `SameSite=None`). Keep `true`
   * deployed. `false` writes plain `SameSite=Lax` cookies, which any page can store, use it
   * for local development over plain http, where a dev server opened at a LAN or VM address
   * cannot store a `Secure` cookie at all.
   */
  COOKIE_SECURE: boolean;
  /** Domain for the cookie */
  COOKIE_DOMAIN: string;
  /** Base hostname allowed for redirects */
  BASE_DOMAIN: string;
  /** Current app hostname used when preserving redirects */
  CURRENT_APP_DOMAIN: string;
  /** URL for the login page */
  LOGIN_PAGE_URL: string;
  /** Base URL for authentication API */
  AUTH_BASE_URL: string;
  /** URL for the launchpad page */
  LAUNCHPAD_PAGE_URL: string;
  /** Endpoint for refreshing tokens */
  REFRESH_ENDPOINT: string;
  /** Endpoint for verifying tokens */
  VERIFY_ENDPOINT: string;
  /** Endpoint for obtaining tokens */
  TOKEN_ENDPOINT: string;
  /** Optional endpoint for revoking the server-side session during logout */
  LOGOUT_ENDPOINT?: string;
  /** Set to true if running on a native platform */
  NATIVE_PLATFORM?: boolean;
  /**
   * Native token store, used only when `NATIVE_PLATFORM` is true. Defaults to AsyncStorage,
   * which is unencrypted app storage that device backups include; pass a Keychain/Keystore-backed
   * store (for example `expo-secure-store` behind {@link NativeTokenStorage}) to keep the tokens
   * out of plain storage. Moving tokens an older build left in AsyncStorage is the app's job.
   */
  NATIVE_STORAGE?: NativeTokenStorage;
  /**
   * Browser migration control. `legacy-shared-cookie` (the default) preserves
   * one-point login for existing applications by reading and writing the
   * JavaScript `token`/`refresh` cookies on `COOKIE_DOMAIN`.
   *
   * `host-session` keeps no credential that another host can read: the refresh
   * token stays in user-management's HttpOnly cookie on its own host, and the
   * app keeps only its access token, in this origin's `localStorage`. A new
   * access token comes from `SESSION_TOKEN_ENDPOINT` (credentialed, preflighted).
   * `COOKIE_DOMAIN` is then used only to delete the legacy cookies on logout.
   *
   * Set `bff-only` only after the application has moved all API traffic and
   * login bootstrap to BffAuth. Native platforms ignore this setting.
   */
  BROWSER_SESSION_MODE?: BrowserSessionMode;
  /** `host-session`: exchanges the auth host's session cookie for an access token. Default `/auth/session/token/`. */
  SESSION_TOKEN_ENDPOINT?: string;
  /** `host-session`: ends the browser session for every app. Default `/auth/session/logout/`. */
  SESSION_LOGOUT_ENDPOINT?: string;
  /**
   * @deprecated Use `BROWSER_SESSION_MODE`. Retained so upgrading this library
   * cannot break applications during the coordinated BFF migration.
   */
  ALLOW_INSECURE_BROWSER_TOKEN_STORAGE?: boolean;
  /** Callback for login event */
  ON_LOGIN?: () => void;
  /** Callback for logout event */
  ON_LOGOUT?: () => void;
};

/**
 * Singleton class for authentication and authorization utilities, call {@link Auth.initialize} once, then {@link Auth.getInstance} for all methods.
 * @category Auth
 */
class Auth {
  private static instance: Auth | null = null;
  private static initialized = false;
  private config: AuthConfig;
  private cachedToken: string | null = null;
  private tokenTimestamp: number | null = null;
  private sessionGeneration = 0;
  /** Host-session: the one in-flight token request, shared by concurrent callers (each would otherwise supersede the last). */
  private hostSessionRevive: Promise<HostSessionReviveResult> | null = null;
  private userSession: {
    bearer: string;
    cached?: { data: Record<string, any>; fetchedAt: number };
  } | null = null;
  // One involuntary redirect per dead session; deliberate login/logout re-arm it below.
  private redirectInProgress = false;
  private static readonly CACHE_DURATION = 60 * 1000; // 1 minute

  private constructor(config: AuthConfig) {
    this.config = config;
  }

  /**
   * Initializes the Auth singleton with the given configuration; must be called before any other Auth method.
   * @param config The authentication configuration object.
   * @throws If already initialized or config is invalid.
   */
  static initialize(config: AuthConfig) {
    if (Auth.initialized) {
      throw new Error(ERROR_MESSAGES.ALREADY_INITIALIZED);
    }
    validateAuthConfig(config);
    if (!config.NATIVE_PLATFORM && config.BROWSER_SESSION_MODE === "bff-only") {
      throw new Error(
        "envoy-ts-auth: Auth browser token APIs are disabled in bff-only mode. Use BffAuth with host-only HttpOnly cookies.",
      );
    }
    Auth.instance = new Auth(config);
    Auth.initialized = true;
  }

  /**
   * Returns the singleton Auth instance.
   * @returns {Auth} The Auth instance.
   * @throws If Auth is not initialized.
   */
  static getInstance(): Auth {
    if (!Auth.initialized || !Auth.instance) {
      throw new Error(ERROR_MESSAGES.NOT_INITIALIZED);
    }
    return Auth.instance;
  }

  /** Resets the Auth singleton so it can be re-initialized (for tests/reconfiguration). */
  static reset() {
    Auth.instance = null;
    Auth.initialized = false;
  }

  private get authConfig() {
    return this.config;
  }

  /** The native token store: `NATIVE_STORAGE` when configured, AsyncStorage otherwise. */
  private get nativeStorage(): NativeTokenStorage {
    return this.authConfig.NATIVE_STORAGE ?? AsyncStorage;
  }

  /** Reads a native key, telling a store that cannot be read (a rejected Keychain/Keystore read) apart from a missing key. */
  private async readNativeKey(
    key: string,
  ): Promise<{ readable: true; value: string | null } | { readable: false }> {
    try {
      const data = await this.nativeStorage.getItem(key);
      return {
        readable: true,
        value: data === undefined || data === null ? null : String(data),
      };
    } catch (error) {
      console.error("Error reading key from native storage:", error);
      return { readable: false };
    }
  }

  /** Browser in `host-session` mode: no credential in a cookie, the refresh token stays on the auth host. */
  private get hostSession() {
    return (
      !this.config.NATIVE_PLATFORM &&
      this.config.BROWSER_SESSION_MODE === "host-session"
    );
  }

  /** In host-session mode, the storage key for `key`, or `null` for the refresh token, which JavaScript never holds. */
  private originStorageKey(key: string) {
    if (key === "refresh") return null;
    return key === "token" ? HOST_SESSION_ACCESS_KEY : key;
  }

  /** Drops all in-memory state; token changes must also drop the cached user, since permissions/org membership belong to the token subject that populated it. */
  private clearSessionCache() {
    this.sessionGeneration += 1;
    this.cachedToken = null;
    this.tokenTimestamp = null;
    this.userSession = null;
  }

  /** Removes only the access token, retaining the refresh token for a single refresh attempt. */
  private async clearAccessToken() {
    this.clearSessionCache();
    if (this.authConfig.NATIVE_PLATFORM) {
      await this.nativeStorage.removeItem("token");
    } else if (this.hostSession) {
      removeOriginStorage(HOST_SESSION_ACCESS_KEY);
    } else {
      Cookies.remove("token", cookieAttributes(this.authConfig));
    }
  }

  /** Terminal failure: the credential is gone or the server rejected it, so drop local state and send the user to log in. */
  private async endSession() {
    await this.clearCookies();
    this.redirectToLoginPage();
  }

  /** Best-effort server revocation; local invalidation never depends on it. */
  private async revokeServerSession(
    accessToken: string | null,
    refreshToken: string | null,
  ) {
    if (
      !this.authConfig.LOGOUT_ENDPOINT ||
      (!accessToken && !refreshToken)
    ) {
      return;
    }
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }
      await fetch(
        `${this.authConfig.AUTH_BASE_URL}${this.authConfig.LOGOUT_ENDPOINT}`,
        {
          method: "POST",
          // Bearer-only flow: never let a platform cookie jar attach an ambient session.
          credentials: "omit",
          headers,
          body: JSON.stringify(refreshToken ? { refresh: refreshToken } : {}),
        },
      );
    } catch (error: unknown) {
      console.error("envoy-ts-auth-logout revoke error: ", error);
    }
  }

  /**
   * Returns all cookies as an object. Not available on native platforms.
   * @returns Object of cookie key-value pairs or message if unavailable.
   */
  allCookies() {
    if (!this.authConfig) throw AuthConfigUnavailableError();
    if (this.authConfig.NATIVE_PLATFORM) {
      return { message: "Unavailable" };
    }
    const cookies: Record<string, string> = {};
    document.cookie.split(";").forEach((cookie) => {
      const [key, value] = cookie.trim().split("=");
      if (!key) return;
      try {
        cookies[decodeURIComponent(key)] = decodeURIComponent(value);
      } catch (e) {
        console.warn(`Failed to decode cookie ${key}=${value}`, e);
      }
    });
    return cookies;
  }

  /**
   * Checks whether a given key is present in the storage (cookie or AsyncStorage).
   * @param key - The key to check for presence.
   * @returns A promise that resolves to `true` if the key is present, otherwise `false`.
   * @throws {Error} If the Auth config is unavailable.
   */
  async isKeyPresent(key: string) {
    if (!this.authConfig) throw AuthConfigUnavailableError();
    if (this.authConfig.NATIVE_PLATFORM) {
      try {
        const data = await this.nativeStorage.getItem(key);
        return !!data;
      } catch (error) {
        console.error("Error checking key in native storage:", error);
        return false;
      }
    } else if (this.hostSession) {
      const storageKey = this.originStorageKey(key);
      // The refresh credential is the auth host's HttpOnly cookie: JavaScript cannot see it, the server decides.
      return storageKey === null ? true : readOriginStorage(storageKey) !== null;
    } else {
      const cookies = document.cookie.split(";").map((c) => c.trim());
      return cookies.some((c) => c.startsWith(`${key}=`));
    }
  }

  /**
   * Gets the value for a key from storage (cookie or AsyncStorage).
   * @param key The key to retrieve.
   * @returns The value, or null if it is not found or native storage cannot be read.
   * @throws {Error} If the Auth config is unavailable.
   */
  async getKeyValue(key: string) {
    if (!this.authConfig) throw AuthConfigUnavailableError();
    if (this.authConfig.NATIVE_PLATFORM) {
      // A Keychain/Keystore read can reject; callers get null, as isKeyPresent gives false.
      const read = await this.readNativeKey(key);
      return read.readable ? read.value : null;
    } else if (this.hostSession) {
      const storageKey = this.originStorageKey(key);
      return storageKey === null ? null : readOriginStorage(storageKey) || null;
    } else {
      return Cookies.get(key) || null;
    }
  }

  /**
   * Sets a key-value pair in storage (cookie or AsyncStorage).
   * @param data The key, value, and optional maxAge.
   * @throws {Error} If the Auth config is unavailable.
   */
  async setKeyValue(data: KeyVal) {
    if (!this.authConfig) throw AuthConfigUnavailableError();
    if (this.authConfig.NATIVE_PLATFORM) {
      await this.nativeStorage.setItem(data.key, data.value);
    } else if (this.hostSession) {
      const storageKey = this.originStorageKey(data.key);
      // Never a parent-domain cookie; a refresh token handed to JavaScript is not kept.
      if (storageKey !== null) writeOriginStorage(storageKey, data.value);
    } else {
      Cookies.set(data.key, data.value, {
        ...cookieAttributes(this.authConfig),
        expires: data.maxAge ? Number(data.maxAge) / (60 * 60 * 24) : undefined,
      });
    }
  }

  /**
   * Clears authentication cookies or AsyncStorage tokens.
   * @throws {Error} If the Auth config is unavailable.
   */
  async clearCookies() {
    if (!this.authConfig) throw AuthConfigUnavailableError();
    this.clearSessionCache();
    if (this.authConfig.NATIVE_PLATFORM) {
      const keys = ["token", "refresh"];
      const customStorage = this.authConfig.NATIVE_STORAGE;
      if (customStorage) {
        await Promise.all(keys.map((key) => customStorage.removeItem(key)));
        return;
      }
      const nativeStorage = AsyncStorage as typeof AsyncStorage & {
        removeMany?: (keys: string[]) => Promise<void>;
      };
      if (nativeStorage.removeMany) {
        await nativeStorage.removeMany(keys);
      } else {
        await nativeStorage.multiRemove(keys);
      }
    } else if (this.hostSession) {
      // Local only: the legacy cookies may still serve apps that have not migrated; logout() removes them.
      removeOriginStorage(HOST_SESSION_ACCESS_KEY);
    } else {
      Cookies.remove("token", cookieAttributes(this.authConfig));
      Cookies.remove("refresh", cookieAttributes(this.authConfig));
    }
  }

  /**
   * Redirects the user to the login page or calls ON_LOGOUT callback; a no-op once a redirect is under way, or when the login page is the page already showing.
   * @throws {Error} If the Auth config is unavailable.
   */
  redirectToLoginPage() {
    if (!this.authConfig) throw AuthConfigUnavailableError();
    if (this.redirectInProgress) return;
    if (this.authConfig.ON_LOGOUT instanceof Function) {
      this.redirectInProgress = true;
      return this.authConfig.ON_LOGOUT();
    }
    if (!this.authConfig.NATIVE_PLATFORM && this.authConfig.LOGIN_PAGE_URL) {
      const loginUrl = new URL(this.authConfig.LOGIN_PAGE_URL);
      // The login app points LOGIN_PAGE_URL at itself, so navigating from there would loop it.
      if (isCurrentPage(loginUrl)) return;
      const redirectUrl = getValidatedRedirectUrl(
        location.href,
        this.authConfig,
      );

      if (
        redirectUrl &&
        normalizeHostname(location.hostname) ===
          normalizeHostname(this.authConfig.CURRENT_APP_DOMAIN)
      ) {
        loginUrl.searchParams.set(REDIRECT_DESTINATION_URL, redirectUrl);
      }

      this.redirectInProgress = true;
      location.href = loginUrl.toString();
    }
  }

  /**
   * Redirects the user to the source page or calls ON_LOGIN callback.
   * @throws {Error} If the Auth config is unavailable.
   */
  redirectToSourcePage() {
    if (!this.authConfig) throw AuthConfigUnavailableError();
    if (this.authConfig.ON_LOGIN instanceof Function) {
      return this.authConfig.ON_LOGIN();
    }
    const searchParams = new URLSearchParams(location.search);
    const sourceUrl =
      getValidatedRedirectUrl(
        searchParams.get(REDIRECT_DESTINATION_URL),
        this.authConfig,
      ) ?? this.authConfig.LAUNCHPAD_PAGE_URL;
    if (!this.authConfig.NATIVE_PLATFORM && sourceUrl)
      location.replace(sourceUrl);
  }

  /**
   * Gets the current user from the API or cache; only a 401 triggers the login redirect, other failures (403/429/5xx) resolve to `null`.
   * @returns The user object or null if not found.
   * @throws {Error} If the Auth config is unavailable.
   */
  async getUser() {
    if (!this.authConfig) throw AuthConfigUnavailableError();
    try {
      const beforeLookup = this.sessionGeneration;
      const token = await this.getToken();
      if (!token) return null;
      const generation = this.sessionGeneration;
      // A delegated token getter can provide a bearer without using Auth's storage.
      // When storage is involved, the exact access credential must stay current.
      const storageBacked =
        this.cachedToken !== null || beforeLookup !== generation;
      if (storageBacked) {
        const stored = await this.getKeyValue("token");
        if (generation !== this.sessionGeneration || stored !== token) {
          return null;
        }
      }

      const session =
        this.userSession?.bearer === token ? this.userSession : { bearer: token };
      this.userSession = session;
      if (
        session.cached?.data &&
        Date.now() - session.cached.fetchedAt < Auth.CACHE_DURATION
      ) {
        return session.cached.data;
      }
      const response = await fetchIdempotentWithRetry(
        `${this.authConfig.AUTH_BASE_URL}/auth/me/`,
        {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
        },
      );
      if (response) {
        // 403/429/5xx do not invalidate a session.
        if (!response.ok && !isSessionError(response.status)) return null;
        const data = response.ok ? await response.json() : null;
        const currentToken = storageBacked
          ? await this.getKeyValue("token")
          : token;
        // Check after decoding as another tab may replace the bearer at either await.
        if (this.userSession !== session || currentToken !== token) {
          return null;
        }
        if (response.ok) {
          session.cached = { data, fetchedAt: Date.now() };
          return data;
        }
        await this.endSession();
      }
    } catch (error: unknown) {
      const err = error as ErrorHandler;
      console.error("envoy-ts-auth-getUser error: ", err);
    }
  }

  /**
   * Gets the permissions for the current user.
   * @returns Array of permissions or empty array.
   * @throws {Error} If the Auth config is unavailable.
   */
  async getPermissions() {
    if (!this.authConfig) throw AuthConfigUnavailableError();
    try {
      const user = await this.getUser();
      if (user) {
        // Union `permissions` + `groups_detailed`, normalize, dedupe codenames.
        const topLevel: string[] = Array.isArray(user.permissions) ? user.permissions : [];
        const groupPermissions: string[] = user?.groups_detailed
          ? Object.values(user.groups_detailed)
              .map((entry: any) => entry?.permissions ?? [])
              .flat()
          : [];
        const normalized = [...topLevel, ...groupPermissions].map(
          (permission) => String(permission).split(".").pop() as string,
        );
        return Array.from(new Set(normalized));
      }
    } catch (error: unknown) {
      const err = error as ErrorHandler;
      console.error("Unable to get permissions: ", err);
    }
  }

  /**
   * Whether the current user holds the given permission codename.
   * @param codename Canonical bare permission codename (e.g. "gateway-config-apply").
   */
  async hasPermission(codename: string): Promise<boolean> {
    const permissions = (await this.getPermissions()) ?? [];
    return permissions.includes(codename);
  }

  /**
   * Whether the current user holds ANY of the given permission codenames.
   */
  async hasAnyPermission(codenames: readonly string[]): Promise<boolean> {
    const permissions = new Set((await this.getPermissions()) ?? []);
    return codenames.some((codename) => permissions.has(codename));
  }

  /**
   * Whether the current user holds ALL of the given permission codenames.
   */
  async hasAllPermissions(codenames: readonly string[]): Promise<boolean> {
    const permissions = new Set((await this.getPermissions()) ?? []);
    return codenames.every((codename) => permissions.has(codename));
  }

  /**
   * Gets the groups for the current user.
   * @returns Array of group names or empty array.
   * @throws {Error} If the Auth config is unavailable.
   */
  async getGroups() {
    if (!this.authConfig) throw AuthConfigUnavailableError();
    try {
      const user = await this.getUser();
      if (user) {
        const groups: string[] = user?.groups_detailed
          ? Object.keys(user?.groups_detailed)
          : [];
        return groups;
      }
    } catch (error: unknown) {
      const err = error as ErrorHandler;
      console.error("Unable to get groups: ", err);
    }
  }

  /**
   * Gets the current access token from storage or API.
   * @returns The access token string or null.
   * @throws {Error} If the Auth config is unavailable.
   */
  async getToken() {
    const currentTime = Date.now();
    if (
      this.cachedToken &&
      this.tokenTimestamp &&
      currentTime - this.tokenTimestamp < Auth.CACHE_DURATION
    ) {
      // Cookies can change in another tab; never let cache outlive that.
      const storedToken = await this.getKeyValue("token");
      if (storedToken === this.cachedToken) {
        return this.cachedToken;
      }
      this.clearSessionCache();
    }
    if (!this.authConfig) throw AuthConfigUnavailableError();
    const isPresent = await this.isKeyPresent("token");
    if (isPresent) {
      const token = await this.getKeyValue("token");
      let response: Response | null = null;
      try {
        response = await fetch(
          `${this.authConfig.AUTH_BASE_URL}${this.authConfig.VERIFY_ENDPOINT}`,
          {
            method: "POST",
            credentials: "omit",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ token }),
          },
        );
      } catch (error: unknown) {
        const err = error as ErrorHandler;
        console.error("envoy-ts-auth-getToken verify error: ", err);
      }
      if (response?.status === 200) {
        this.cachedToken = token;
        this.tokenTimestamp = Date.now();
        return token;
      }
      if (response?.status === 403) {
        await this.endSession();
        return null;
      }
    }
    const revivedToken = await this.reviveToken();
    return typeof revivedToken === "string" ? revivedToken : null;
  }

  /**
   * Attempts to revive the access token using the refresh token; a missing or rejected refresh token ends the session and redirects, while a server or network failure keeps it for a later attempt.
   * @returns The new access token or error status/message.
   * @throws {Error} If the Auth config is unavailable.
   */
  async reviveToken() {
    if (!this.authConfig) throw AuthConfigUnavailableError();
    if (this.hostSession) return this.reviveFromHostSession();
    const nativeRefresh = this.authConfig.NATIVE_PLATFORM
      ? await this.readNativeKey("refresh")
      : null;
    // Storage that cannot be read (before the first unlock, a busy keystore) is not a missing credential: keep it.
    if (nativeRefresh?.readable === false) {
      return { status: "failed", message: "Token storage unavailable" };
    }
    const isRefreshTokenPresent = nativeRefresh
      ? !!nativeRefresh.value
      : await this.isKeyPresent("refresh");
    if (!isRefreshTokenPresent) {
      // The common way a session ends; without a redirect callers read the null token as "no permissions".
      await this.endSession();
      return {
        status: "failed",
        message: "Refresh token cookie, not found. Please log in",
      };
    } else {
      const refreshToken = nativeRefresh
        ? nativeRefresh.value
        : await this.getKeyValue("refresh");
      if (!refreshToken) {
        await this.endSession();
        return {
          status: "failed",
          message: "Invalid refresh token",
        };
      }
      try {
        // Token is untrusted; clear it before the call so it can't be reused.
        await this.clearAccessToken();
        const response = await fetch(
          `${this.authConfig.AUTH_BASE_URL}${this.authConfig.REFRESH_ENDPOINT}`,
          {
            method: "POST",
            credentials: "omit",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${refreshToken}`,
            },
            body: JSON.stringify({ refresh: refreshToken }),
          },
        );
        if (response) {
          if (!this.authConfig) throw AuthConfigUnavailableError();
          if (response.ok) {
            const data = await response.json();
            if (data && data.access) {
              await this.setKeyValue({
                key: "token",
                value: data.access,
                maxAge: this.authConfig.COOKIE_TOKEN_TTL,
              });
              if (data.refresh) {
                await this.setKeyValue({
                  key: "refresh",
                  value: data.refresh,
                  maxAge: this.authConfig.COOKIE_REFRESH_TTL,
                });
              }
              this.cachedToken = data.access;
              this.tokenTimestamp = Date.now();
              return data.access;
            } else {
              await this.endSession();
              return { status: "failed", message: "Invalid refresh response" };
            }
          }
          // The server or the network failed, not the session: keep a refresh token that may still be good for hours.
          if (isRetryableStatus(response.status)) {
            return { status: response.status };
          }
          if (response.status === 401) {
            await this.endSession();
            return { status: response.status };
          }
          if (response?.status === 403) {
            await this.endSession();
            return { status: response?.status };
          }
          if (response.status === 404) {
            await this.endSession();
            return {
              status: response?.status,
              message: "Cookie not found, please log in",
            };
          }
          await this.endSession();
          return { status: response.status };
        }
      } catch (error: unknown) {
        const err = error as ErrorHandler;
        console.error("envoy-ts-auth-reviveToken error: ", err);
        // Offline or a dropped connection says nothing about the refresh token; leave it alone.
        return { status: "failed", message: "Unable to refresh session" };
      }
    }
  }

  /**
   * Host-session revive: asks the auth host for an access token with its HttpOnly session cookie. Same classification
   * as the refresh path: retryable statuses and network errors keep the session, any other failure ends it.
   */
  private reviveFromHostSession(): Promise<HostSessionReviveResult> {
    if (!this.hostSessionRevive) {
      this.hostSessionRevive = this.mintFromHostSession().finally(() => {
        this.hostSessionRevive = null;
      });
    }
    return this.hostSessionRevive;
  }

  private async mintFromHostSession(): Promise<HostSessionReviveResult> {
    // Token is untrusted; clear it before the call so it can't be reused.
    await this.clearAccessToken();
    // A logout or token change while the call is in flight wins: its result must not repopulate the session (INV-4).
    const generation = this.sessionGeneration;
    const superseded = () => generation !== this.sessionGeneration;
    let response: Response;
    try {
      response = await fetch(
        `${this.authConfig.AUTH_BASE_URL}${this.authConfig.SESSION_TOKEN_ENDPOINT ?? DEFAULT_SESSION_TOKEN_ENDPOINT}`,
        {
          method: "POST",
          // The one credential is the auth host's HttpOnly cookie; the custom header forces a CORS preflight,
          // so only origins user-management lists ever send this request.
          credentials: "include",
          headers: { [HOST_SESSION_HEADER]: "1" },
        },
      );
    } catch (error: unknown) {
      console.error("envoy-ts-auth-reviveToken error: ", error);
      return { status: "failed", message: "Unable to refresh session" };
    }
    if (superseded()) {
      return { status: "failed", message: "Session changed" };
    }
    if (response.ok) {
      let data: { access?: unknown } | null = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }
      if (superseded()) {
        return { status: "failed", message: "Session changed" };
      }
      if (data && typeof data.access === "string" && data.access) {
        await this.setKeyValue({ key: "token", value: data.access });
        this.cachedToken = data.access;
        this.tokenTimestamp = Date.now();
        return data.access;
      }
      await this.endSession();
      return { status: "failed", message: "Invalid session response" };
    }
    if (isRetryableStatus(response.status)) {
      return { status: response.status };
    }
    await this.endSession();
    return { status: response.status };
  }

  /** Host-session logout: the auth host ends the session for every app, even without a live access token. */
  private async revokeHostSession(
    accessToken: string | null,
    legacyRefreshToken: string | null,
  ) {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      [HOST_SESSION_HEADER]: "1",
    };
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    try {
      await fetch(
        `${this.authConfig.AUTH_BASE_URL}${this.authConfig.SESSION_LOGOUT_ENDPOINT ?? DEFAULT_SESSION_LOGOUT_ENDPOINT}`,
        {
          method: "POST",
          // Deliberately both: the cookie names the session to end, the bearer is revoked with it.
          credentials: "include",
          headers,
          body: JSON.stringify(
            legacyRefreshToken ? { refresh: legacyRefreshToken } : {},
          ),
        },
      );
    } catch (error: unknown) {
      console.error("envoy-ts-auth-logout revoke error: ", error);
    }
  }

  /**
   * Verifies the current access token, revives if needed; classifies failures exactly as {@link Auth.reviveToken} does.
   * @returns Status object indicating result.
   * @throws {Error} If the Auth config is unavailable.
   */
  async verifyToken() {
    if (!this.authConfig) throw AuthConfigUnavailableError();
    const nativeRefresh = this.authConfig.NATIVE_PLATFORM
      ? await this.readNativeKey("refresh")
      : null;
    // As in reviveToken: unreadable native storage keeps the session.
    if (nativeRefresh?.readable === false) {
      return { status: "failed", message: "Token storage unavailable" };
    }
    const isRefreshTokenPresent = nativeRefresh
      ? !!nativeRefresh.value
      : await this.isKeyPresent("refresh");
    if (!isRefreshTokenPresent) {
      await this.endSession();
      return {
        status: "failed",
        message: "Refresh token cookie, not found. Please log in",
      };
    } else {
      const isTokenPresent = await this.isKeyPresent("token");
      if (!isTokenPresent) {
        const response = await this.reviveToken();
        if (typeof response === "string") return { status: "ok" };
        else
          return {
            status: "failed",
            message: "Access token cookie, not found. Please log in",
          };
      } else {
        const token = await this.getKeyValue("token");
        if (!token) {
          // An empty access-token cookie is the same state as no cookie, and the refresh token is still here.
          const revived = await this.reviveToken();
          if (typeof revived === "string") return { status: "ok" };
          return {
            status: "failed",
            message: "Access token cookie not found. Please log in",
          };
        }
        try {
          const response = await fetch(
            `${this.authConfig.AUTH_BASE_URL}${this.authConfig.VERIFY_ENDPOINT}`,
            {
              method: "POST",
              credentials: "omit",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({ token }),
            },
          );
          if (response.ok) {
            this.cachedToken = token;
            this.tokenTimestamp = Date.now();
            return { status: "ok" };
          }
          // Same rule as reviveToken: a failing server must not cost the user a live session.
          if (isRetryableStatus(response.status)) {
            return { status: response.status };
          }
          if (response?.status === 401) {
            const revivedToken = await this.reviveToken();
            return typeof revivedToken === "string"
              ? { status: "ok" }
              : { status: response.status };
          }
          if (response?.status === 403) {
            await this.endSession();
            return { status: response?.status };
          }
          if (response?.status === 404) {
            await this.endSession();
            return { status: response?.status };
          }
          await this.endSession();
          return { status: response.status };
        } catch (error: unknown) {
          const err = error as ErrorHandler;
          console.error("envoy-ts-auth-verifyToken error: ", err);
          return { status: "failed" };
        }
      }
    }
  }

  /**
   * Logs out the user: clears local storage, best-effort revokes the server session, then always redirects to login, even when an expiry redirect already fired.
   * @throws {Error} If the Auth config is unavailable.
   */
  async logout() {
    if (!this.authConfig) throw AuthConfigUnavailableError();
    let accessToken: string | null = null;
    let refreshToken: string | null = null;
    try {
      accessToken = await this.getKeyValue("token");
      refreshToken = await this.getKeyValue("refresh");
    } catch (error: unknown) {
      console.error("envoy-ts-auth-logout storage error: ", error);
    }
    if (this.hostSession) {
      // A not-yet-migrated app's shared cookies belong to the same sign-in: log out means everywhere.
      const legacyRefreshToken = Cookies.get("refresh") || null;
      await this.clearCookies();
      Cookies.remove("token", cookieAttributes(this.authConfig));
      Cookies.remove("refresh", cookieAttributes(this.authConfig));
      await this.revokeHostSession(accessToken, legacyRefreshToken);
      this.redirectInProgress = false;
      this.redirectToLoginPage();
      return;
    }
    // Clear local creds first; a slow auth service can't stay logged in.
    await this.clearCookies();
    await this.revokeServerSession(accessToken, refreshToken);
    // Asking to log out is deliberate, so it outranks the de-duplication of involuntary redirects.
    this.redirectInProgress = false;
    this.redirectToLoginPage();
  }

  /**
   * Logs in the user with username and password.
   * @param username The username.
   * @param password The password.
   * @returns True if login successful, false otherwise.
   * @throws {Error} If the Auth config is unavailable.
   */
  async login(username: string, password: string) {
    if (!this.authConfig) throw AuthConfigUnavailableError();
    try {
      const response = await fetch(
        `${this.authConfig.AUTH_BASE_URL}${this.authConfig.TOKEN_ENDPOINT}`,
        {
          method: "POST",
          // Host-session: the response's HttpOnly session cookie must be stored on the auth host.
          credentials: this.hostSession ? "include" : "omit",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ username, password }),
        },
      );
      if (response) {
        if (!this.authConfig) throw AuthConfigUnavailableError();
        if (response.status === 200) {
          const data = await response.json();
          if (data.refresh === undefined) {
            await this.clearCookies();
            return false;
          }
          if (data && data.access) {
            // Login can change accounts; drop old subject's caches first.
            const previousAccessToken = await this.getKeyValue("token");
            const previousRefreshToken = await this.getKeyValue("refresh");
            await this.clearCookies();
            await this.revokeServerSession(
              previousAccessToken,
              previousRefreshToken,
            );
            await this.setKeyValue({
              key: "token",
              value: data.access,
              maxAge: this.authConfig.COOKIE_TOKEN_TTL,
            });
            await this.setKeyValue({
              key: "refresh",
              value: data.refresh,
              maxAge: this.authConfig.COOKIE_REFRESH_TTL,
            });
            this.cachedToken = data.access;
            this.tokenTimestamp = Date.now();
            // A fresh session re-arms the redirect, for apps that handle ON_LOGOUT without navigating.
            this.redirectInProgress = false;
            this.redirectToSourcePage();
            return true;
          } else return false;
        }
      }
    } catch (error: unknown) {
      const err = error as ErrorHandler;
      console.error("envoy-ts-auth-login error: ", err);
      await this.clearCookies();
      return false;
    }
  }

  /**
   * Checks if logged in; on web, a valid token also triggers a redirect to `continue` or `LAUNCHPAD_PAGE_URL` (side-effect, for login/guard pages).
   * @returns True if logged in, false otherwise.
   * @throws {Error} If unable to check login status.
   */
  async isLoggedIn() {
    try {
      const token = await this.getToken();
      if (token) {
        if (!this.authConfig) throw AuthConfigUnavailableError();
        const searchParams = new URLSearchParams(location.search);
        const sourceUrl =
          getValidatedRedirectUrl(
            searchParams.get(REDIRECT_DESTINATION_URL),
            this.authConfig,
          ) ?? this.authConfig.LAUNCHPAD_PAGE_URL;
        if (!this.authConfig.NATIVE_PLATFORM && sourceUrl)
          location.replace(sourceUrl);
        return true;
      }
      return false;
    } catch (error) {
      throw new Error(ERROR_MESSAGES.UNABLE_TO_CHECK_LOGIN_STATUS);
    }
  }
}

export { Auth };

/**
 * Whether an HTTP status from a business API call signals a broken session, only 401 qualifies, not 403 (permission-denied, still authenticated).
 * @param status HTTP status code from a business API response.
 * @category Auth
 */
export function isSessionError(status: number): boolean {
  return status === 401;
}

// Canonical permission catalog, generated from user-management.
export {
  PERMISSIONS,
  PERMISSION_SET,
  PERMISSIONS_BY_MODULE,
  type Permission,
} from "./permissions.generated";

export {
  LocaleRuntime,
  createAsyncStorageLocaleStorage,
  createBrowserLocaleStorage,
  type AsyncStorageLike,
  type BrowserStorageLike,
  type EffectiveLocale,
  type LocaleCacheEnvelope,
  type LocaleIdentity,
  type LocaleRefreshResult,
  type LocaleRuntimeConfig,
  type LocaleStorage,
  type LocaleTranslations,
} from "./locale";

/**
 * The attributes every session cookie is written and removed with. `SameSite=None` is the shared-
 * cookie default, but browsers accept it only together with `Secure`, and store a `Secure` cookie
 * only in a secure context (https, localhost, loopback). So `COOKIE_SECURE: false`, local
 * development over plain http, writes `SameSite=Lax` instead, which any page can store, a LAN
 * or VM address included; `None` without `Secure` would be rejected outright and the session
 * would silently never persist.
 */
function cookieAttributes(config: AuthConfig): Cookies.CookieAttributes {
  return {
    domain: config.COOKIE_DOMAIN,
    secure: config.COOKIE_SECURE,
    sameSite: config.COOKIE_SECURE ? "None" : "Lax",
  };
}

function AuthConfigUnavailableError() {
  return new Error(ERROR_MESSAGES.CONFIG_UNAVAILABLE);
}

/** Validates required AuthConfig fields and BASE_DOMAIN/CURRENT_APP_DOMAIN format; throws if invalid. */
function validateAuthConfig(config: AuthConfig) {
  const requiredProperties = [
    "COOKIE_TOKEN_TTL",
    "COOKIE_REFRESH_TTL",
    "COOKIE_SECURE",
    "COOKIE_DOMAIN",
    "BASE_DOMAIN",
    "CURRENT_APP_DOMAIN",
    "LOGIN_PAGE_URL",
    "AUTH_BASE_URL",
    "LAUNCHPAD_PAGE_URL",
    "REFRESH_ENDPOINT",
    "VERIFY_ENDPOINT",
    "TOKEN_ENDPOINT",
  ];
  const missingProperties: string[] = requiredProperties.filter(
    (prop) => !config.hasOwnProperty(prop),
  );
  if (missingProperties.length > 0) {
    throw new Error(
      `${ERROR_MESSAGES.MISSING_PROPERTIES}: ${missingProperties.join(", ")}`,
    );
  }

  if (
    config.BROWSER_SESSION_MODE !== undefined &&
    config.BROWSER_SESSION_MODE !== "legacy-shared-cookie" &&
    config.BROWSER_SESSION_MODE !== "host-session" &&
    config.BROWSER_SESSION_MODE !== "bff-only"
  ) {
    throw new Error(
      "envoy-ts-auth: BROWSER_SESSION_MODE must be legacy-shared-cookie, host-session or bff-only.",
    );
  }

  const nativeStorage = config.NATIVE_STORAGE;
  if (
    nativeStorage !== undefined &&
    (nativeStorage === null ||
      typeof nativeStorage.getItem !== "function" ||
      typeof nativeStorage.setItem !== "function" ||
      typeof nativeStorage.removeItem !== "function")
  ) {
    throw new Error(
      "envoy-ts-auth: NATIVE_STORAGE must provide getItem, setItem and removeItem.",
    );
  }

  const baseDomain = normalizeHostname(config.BASE_DOMAIN);
  const currentAppDomain = normalizeHostname(config.CURRENT_APP_DOMAIN);

  if (!baseDomain) {
    throw new Error("envoy-ts-auth: BASE_DOMAIN must be a valid hostname.");
  }

  if (
    currentAppDomain !== baseDomain &&
    !isSingleLevelSubdomain(currentAppDomain, baseDomain)
  ) {
    throw new Error(
      "envoy-ts-auth: CURRENT_APP_DOMAIN must match BASE_DOMAIN or be a single-level subdomain of it.",
    );
  }
}

function getValidatedRedirectUrl(
  candidateUrl: string | null,
  config: AuthConfig,
): string | null {
  if (!candidateUrl) return null;

  try {
    const parsedUrl = new URL(candidateUrl);
    const hostname = normalizeHostname(parsedUrl.hostname);
    const baseDomain = normalizeHostname(config.BASE_DOMAIN);

    if (
      parsedUrl.protocol !== "https:" ||
      parsedUrl.username ||
      parsedUrl.password ||
      !isAllowedRedirectHostname(hostname, baseDomain)
    ) {
      return null;
    }

    return parsedUrl.toString();
  } catch {
    return null;
  }
}

function isAllowedRedirectHostname(hostname: string, baseDomain: string) {
  return (
    hostname === baseDomain || isSingleLevelSubdomain(hostname, baseDomain)
  );
}

function isSingleLevelSubdomain(hostname: string, baseDomain: string) {
  if (!hostname.endsWith(`.${baseDomain}`)) {
    return false;
  }

  const subdomain = hostname.slice(0, -(baseDomain.length + 1));
  return Boolean(subdomain) && !subdomain.includes(".");
}

function normalizeHostname(hostname: string) {
  return hostname.trim().toLowerCase().replace(/^\.+/, "").replace(/\.+$/, "");
}

/** Whether `target` is the page already showing, compared on origin and path only, the query carries `continue`, which differs per visit. */
function isCurrentPage(target: URL) {
  try {
    const current = new URL(location.href);
    return (
      current.origin === target.origin &&
      stripTrailingSlash(current.pathname) === stripTrailingSlash(target.pathname)
    );
  } catch {
    // No parseable location (native, SSR): the caller's own platform guards decide.
    return false;
  }
}

function stripTrailingSlash(pathname: string) {
  return pathname.replace(/\/+$/, "");
}
