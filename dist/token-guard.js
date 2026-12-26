"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.readClaims = readClaims;
exports.tokenExpiresSoon = tokenExpiresSoon;
exports.guardTokenRefresh = guardTokenRefresh;
/** Refresh this long before `exp`: `Auth` caches a verified token for 60 s without re-reading `exp`. */
const REFRESH_MARGIN_SECONDS = 60;
/**
 * Reads a JWT's claims without verifying the signature, so use them for hints such as expiry or a cache key, never to grant access.
 * @param token The encoded JWT.
 * @returns The claims, or `null` for a token that is not a readable JWT or a runtime without `atob`. Non-ASCII text in a claim is not decoded.
 * @category Auth
 */
function readClaims(token) {
    const payload = token.split(".")[1];
    if (!payload)
        return null;
    try {
        const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
        const padding = "=".repeat((4 - (base64.length % 4)) % 4);
        const claims = JSON.parse(atob(base64 + padding));
        return claims && typeof claims === "object" ? claims : null;
    }
    catch (_a) {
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
function tokenExpiresSoon(token, nowMs = Date.now()) {
    const claims = readClaims(token);
    if (typeof (claims === null || claims === void 0 ? void 0 : claims.exp) !== "number")
        return false;
    const lifetime = typeof claims.iat === "number" ? claims.exp - claims.iat : Infinity;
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
function guardTokenRefresh(auth) {
    const verifyOrRevive = auth.getToken.bind(auth);
    let pending = null;
    // Server clock minus this device's, read from the iat of each token refreshed here.
    let skewMs = 0;
    let judgeExpiry = true;
    const refresh = () => __awaiter(this, void 0, void 0, function* () {
        var _a;
        const revived = yield auth.reviveToken();
        if (typeof revived !== "string")
            return null;
        const iat = (_a = readClaims(revived)) === null || _a === void 0 ? void 0 : _a.iat;
        if (typeof iat === "number")
            skewMs = iat * 1000 - Date.now();
        // A token fresh from the server that still reads as expiring: this clock can't judge exp, so the server does.
        if (tokenExpiresSoon(revived, Date.now() + skewMs))
            judgeExpiry = false;
        return revived;
    });
    const lookup = () => __awaiter(this, void 0, void 0, function* () {
        const saved = yield auth.getKeyValue("token");
        if (saved &&
            judgeExpiry &&
            tokenExpiresSoon(saved, Date.now() + skewMs) &&
            // Without a refresh token the library's own verify decides.
            (yield auth.isKeyPresent("refresh"))) {
            return refresh();
        }
        return verifyOrRevive();
    });
    const sharedLookup = () => {
        pending !== null && pending !== void 0 ? pending : (pending = lookup().finally(() => {
            pending = null;
        }));
        return pending;
    };
    auth.getToken = () => __awaiter(this, void 0, void 0, function* () {
        // The session can change while a shared lookup is pending, so each caller checks its result against storage.
        for (let attempt = 0; attempt < 2; attempt++) {
            const token = yield sharedLookup();
            const stored = yield auth.getKeyValue("token");
            if (stored === token)
                return token;
            // Logged out meanwhile: another lookup could sign back in from a host session that is still being revoked.
            if (!stored)
                return null;
        }
        return null;
    });
}
