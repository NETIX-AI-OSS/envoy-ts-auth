import type { Auth } from "./index";
/**
 * Claims read from a JWT without checking its signature, see {@link readClaims}.
 * @category Types
 */
export type TokenClaims = {
    /** Expiry, in seconds since the epoch when it is a number. */
    exp?: unknown;
    /** Issue time, in seconds since the epoch when it is a number. */
    iat?: unknown;
    [claim: string]: unknown;
};
/**
 * Reads a JWT's claims without verifying the signature, so use them for hints such as expiry or a cache key, never to grant access.
 * @param token The encoded JWT.
 * @returns The claims, or `null` for a token that is not a readable JWT or a runtime without `atob`. Non-ASCII text in a claim is not decoded.
 * @category Auth
 */
export declare function readClaims(token: string): TokenClaims | null;
/**
 * Whether a JWT has expired or expires within 60 seconds (half its lifetime, when that is shorter).
 * @param token The encoded JWT.
 * @param nowMs The time to judge against, in milliseconds. Default `Date.now()`.
 * @returns `false` for a token with no readable `exp`, which is left to the server to judge.
 * @category Auth
 */
export declare function tokenExpiresSoon(token: string, nowMs?: number): boolean;
/**
 * Opt-in: replaces `getToken` on this instance so that concurrent callers share one lookup, and an expiring token is
 * refreshed straight away instead of being sent to the verify endpoint first. Without it, every concurrent caller
 * verifies and refreshes an expired token on its own. `getUser` and the permission helpers use the replacement too.
 *
 * Call it once, right after {@link Auth.initialize}. Failures keep or end the session exactly as {@link Auth.reviveToken}
 * does, and a token is only returned while it is still the stored one.
 * @param auth The instance to guard, normally `Auth.getInstance()`.
 * @category Auth
 */
export declare function guardTokenRefresh(auth: Pick<Auth, "getToken" | "getKeyValue" | "isKeyPresent" | "reviveToken">): void;
