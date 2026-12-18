export { BffAuth, type BffAuthConfig, type BffSession } from "./bff";
/**
 * Test-only hook that swaps the default `setTimeout`-based sleep used by {@link fetchIdempotentWithRetry}, so tests skip real backoff delays.
 * @internal
 */
export declare function __setDefaultRetrySleepForTests(sleep: (ms: number) => Promise<void>): void;
/**
 * Key-value pair for storage operations (cookie or AsyncStorage), used by {@link Auth.setKeyValue}.
 * @category Types
 */
export type KeyVal = {
    key: string;
    value: string;
    maxAge?: string;
};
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
/**
 * Where a browser keeps its session, see {@link AuthConfig.BROWSER_SESSION_MODE}.
 * @category Types
 */
export type BrowserSessionMode = "legacy-shared-cookie" | "host-session" | "bff-only";
/**
 * This origin's `localStorage` key for the access token in `host-session` mode, for code that handles it
 * synchronously, such as a sign-in page that receives the token itself. It never holds a refresh token.
 * @category Auth
 */
export declare const HOST_SESSION_ACCESS_KEY = "nx_access";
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
declare class Auth {
    private static instance;
    private static initialized;
    private config;
    private cachedToken;
    private tokenTimestamp;
    private sessionGeneration;
    /** Host-session: the one in-flight token request, shared by concurrent callers (each would otherwise supersede the last). */
    private hostSessionRevive;
    private userSession;
    private redirectInProgress;
    private static readonly CACHE_DURATION;
    private constructor();
    /**
     * Initializes the Auth singleton with the given configuration; must be called before any other Auth method.
     * @param config The authentication configuration object.
     * @throws If already initialized or config is invalid.
     */
    static initialize(config: AuthConfig): void;
    /**
     * Returns the singleton Auth instance.
     * @returns {Auth} The Auth instance.
     * @throws If Auth is not initialized.
     */
    static getInstance(): Auth;
    /** Resets the Auth singleton so it can be re-initialized (for tests/reconfiguration). */
    static reset(): void;
    private get authConfig();
    /** The native token store: `NATIVE_STORAGE` when configured, AsyncStorage otherwise. */
    private get nativeStorage();
    /** Reads a native key, telling a store that cannot be read (a rejected Keychain/Keystore read) apart from a missing key. */
    private readNativeKey;
    /** Browser in `host-session` mode: no credential in a cookie, the refresh token stays on the auth host. */
    private get hostSession();
    /** In host-session mode, the storage key for `key`, or `null` for the refresh token, which JavaScript never holds. */
    private originStorageKey;
    /** Drops all in-memory state; token changes must also drop the cached user, since permissions/org membership belong to the token subject that populated it. */
    private clearSessionCache;
    /** Removes only the access token, retaining the refresh token for a single refresh attempt. */
    private clearAccessToken;
    /** Terminal failure: the credential is gone or the server rejected it, so drop local state and send the user to log in. */
    private endSession;
    /** Best-effort server revocation; local invalidation never depends on it. */
    private revokeServerSession;
    /**
     * Returns all cookies as an object. Not available on native platforms.
     * @returns Object of cookie key-value pairs or message if unavailable.
     */
    allCookies(): Record<string, string>;
    /**
     * Checks whether a given key is present in the storage (cookie or AsyncStorage).
     * @param key - The key to check for presence.
     * @returns A promise that resolves to `true` if the key is present, otherwise `false`.
     * @throws {Error} If the Auth config is unavailable.
     */
    isKeyPresent(key: string): Promise<boolean>;
    /**
     * Gets the value for a key from storage (cookie or AsyncStorage).
     * @param key The key to retrieve.
     * @returns The value, or null if it is not found or native storage cannot be read.
     * @throws {Error} If the Auth config is unavailable.
     */
    getKeyValue(key: string): Promise<string | null>;
    /**
     * Sets a key-value pair in storage (cookie or AsyncStorage).
     * @param data The key, value, and optional maxAge.
     * @throws {Error} If the Auth config is unavailable.
     */
    setKeyValue(data: KeyVal): Promise<void>;
    /**
     * Clears authentication cookies or AsyncStorage tokens.
     * @throws {Error} If the Auth config is unavailable.
     */
    clearCookies(): Promise<void>;
    /**
     * Redirects the user to the login page or calls ON_LOGOUT callback; a no-op once a redirect is under way, or when the login page is the page already showing.
     * @throws {Error} If the Auth config is unavailable.
     */
    redirectToLoginPage(): void;
    /**
     * Redirects the user to the source page or calls ON_LOGIN callback.
     * @throws {Error} If the Auth config is unavailable.
     */
    redirectToSourcePage(): void;
    /**
     * Gets the current user from the API or cache; only a 401 triggers the login redirect, other failures (403/429/5xx) resolve to `null`.
     * @returns The user object or null if not found.
     * @throws {Error} If the Auth config is unavailable.
     */
    getUser(): Promise<any>;
    /**
     * Gets the permissions for the current user.
     * @returns Array of permissions or empty array.
     * @throws {Error} If the Auth config is unavailable.
     */
    getPermissions(): Promise<string[] | undefined>;
    /**
     * Whether the current user holds the given permission codename.
     * @param codename Canonical bare permission codename (e.g. "gateway-config-apply").
     */
    hasPermission(codename: string): Promise<boolean>;
    /**
     * Whether the current user holds ANY of the given permission codenames.
     */
    hasAnyPermission(codenames: readonly string[]): Promise<boolean>;
    /**
     * Whether the current user holds ALL of the given permission codenames.
     */
    hasAllPermissions(codenames: readonly string[]): Promise<boolean>;
    /**
     * Gets the groups for the current user.
     * @returns Array of group names or empty array.
     * @throws {Error} If the Auth config is unavailable.
     */
    getGroups(): Promise<string[] | undefined>;
    /**
     * Gets the current access token from storage or API.
     * @returns The access token string or null.
     * @throws {Error} If the Auth config is unavailable.
     */
    getToken(): Promise<string | null>;
    /**
     * Attempts to revive the access token using the refresh token; a missing or rejected refresh token ends the session and redirects, while a server or network failure keeps it for a later attempt.
     * @returns The new access token or error status/message.
     * @throws {Error} If the Auth config is unavailable.
     */
    reviveToken(): Promise<any>;
    /**
     * Host-session revive: asks the auth host for an access token with its HttpOnly session cookie. Same classification
     * as the refresh path: retryable statuses and network errors keep the session, any other failure ends it.
     */
    private reviveFromHostSession;
    private mintFromHostSession;
    /** Host-session logout: the auth host ends the session for every app, even without a live access token. */
    private revokeHostSession;
    /**
     * Verifies the current access token, revives if needed; classifies failures exactly as {@link Auth.reviveToken} does.
     * @returns Status object indicating result.
     * @throws {Error} If the Auth config is unavailable.
     */
    verifyToken(): Promise<{
        status: string;
        message: string;
    } | {
        status: string;
        message?: undefined;
    } | {
        status: number;
        message?: undefined;
    }>;
    /**
     * Logs out the user: clears local storage, best-effort revokes the server session, then always redirects to login, even when an expiry redirect already fired.
     * @throws {Error} If the Auth config is unavailable.
     */
    logout(): Promise<void>;
    /**
     * Logs in the user with username and password.
     * @param username The username.
     * @param password The password.
     * @returns True if login successful, false otherwise.
     * @throws {Error} If the Auth config is unavailable.
     */
    login(username: string, password: string): Promise<boolean | undefined>;
    /**
     * Checks if logged in; on web, a valid token also triggers a redirect to `continue` or `LAUNCHPAD_PAGE_URL` (side-effect, for login/guard pages).
     * @returns True if logged in, false otherwise.
     * @throws {Error} If unable to check login status.
     */
    isLoggedIn(): Promise<boolean>;
}
export { Auth };
/**
 * Whether an HTTP status from a business API call signals a broken session, only 401 qualifies, not 403 (permission-denied, still authenticated).
 * @param status HTTP status code from a business API response.
 * @category Auth
 */
export declare function isSessionError(status: number): boolean;
export { PERMISSIONS, PERMISSION_SET, PERMISSIONS_BY_MODULE, type Permission, } from "./permissions.generated";
export { LocaleRuntime, createAsyncStorageLocaleStorage, createBrowserLocaleStorage, type AsyncStorageLike, type BrowserStorageLike, type EffectiveLocale, type LocaleCacheEnvelope, type LocaleIdentity, type LocaleRefreshResult, type LocaleRuntimeConfig, type LocaleStorage, type LocaleTranslations, } from "./locale";
