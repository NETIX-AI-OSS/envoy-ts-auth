import type { Auth } from "./index";

/** Refresh this long before `exp`: `Auth` caches a verified token for 60 s without re-reading `exp`. */
const REFRESH_MARGIN_SECONDS = 60;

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
export function readClaims(token: string): TokenClaims | null {
  const payload = token.split(".")[1];
  if (!payload) return null;
  try {
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padding = "=".repeat((4 - (base64.length % 4)) % 4);
    const claims: unknown = JSON.parse(atob(base64 + padding));
    return claims && typeof claims === "object" ? (claims as TokenClaims) : null;
  } catch {
    return null;
  }
}

/**
 * Whether a JWT has expired or expires within 60 seconds (half its lifetime, when that is shorter).
 * @param token The encoded JWT.
 * @param nowMs The time to judge against, in milliseconds. Default `Date.now()`.
 * @returns `false` for a token with no readable `exp`, which is left to the server to judge.
 * @category Auth
 */
export function tokenExpiresSoon(token: string, nowMs = Date.now()): boolean {
  const claims = readClaims(token);
  if (typeof claims?.exp !== "number") return false;
  const lifetime =
    typeof claims.iat === "number" ? claims.exp - claims.iat : Infinity;
  // An iat after exp gives a negative lifetime, which must not push the limit past exp.
  const margin = Math.max(0, Math.min(REFRESH_MARGIN_SECONDS, lifetime / 2));
  return claims.exp - margin <= nowMs / 1000;
}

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
export function guardTokenRefresh(
  auth: Pick<Auth, "getToken" | "getKeyValue" | "isKeyPresent" | "reviveToken">,
): void {
  const verifyOrRevive = auth.getToken.bind(auth);
  let pending: Promise<string | null> | null = null;
  // Server clock minus this device's, read from the iat of each token refreshed here.
  let skewMs = 0;
  let judgeExpiry = true;

  const refresh = async (): Promise<string | null> => {
    const revived: unknown = await auth.reviveToken();
    if (typeof revived !== "string") return null;
    const iat = readClaims(revived)?.iat;
    if (typeof iat === "number") skewMs = iat * 1000 - Date.now();
    // A token fresh from the server that still reads as expiring: this clock can't judge exp, so the server does.
    if (tokenExpiresSoon(revived, Date.now() + skewMs)) judgeExpiry = false;
    return revived;
  };

  const lookup = async (): Promise<string | null> => {
    const saved = await auth.getKeyValue("token");
    if (
      saved &&
      judgeExpiry &&
      tokenExpiresSoon(saved, Date.now() + skewMs) &&
      // Without a refresh token the library's own verify decides.
      (await auth.isKeyPresent("refresh"))
    ) {
      return refresh();
    }
    return verifyOrRevive();
  };

  const sharedLookup = () => {
    pending ??= lookup().finally(() => {
      pending = null;
    });
    return pending;
  };

  auth.getToken = async () => {
    // The session can change while a shared lookup is pending, so each caller checks its result against storage.
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = await sharedLookup();
      const stored = await auth.getKeyValue("token");
      if (stored === token) return token;
      // Logged out meanwhile: another lookup could sign back in from a host session that is still being revoked.
      if (!stored) return null;
    }
    return null;
  };
}
