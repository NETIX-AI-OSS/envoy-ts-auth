[**envoy-ts-auth**](../README.md)

***

[envoy-ts-auth](../README.md) / guardTokenRefresh

# Function: guardTokenRefresh()

> **guardTokenRefresh**(`auth`): `void`

Defined in: [src/token-guard.ts:64](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/token-guard.ts#L64)

Opt-in: replaces `getToken` on this instance so that concurrent callers share one lookup, and an expiring token is
refreshed straight away instead of being sent to the verify endpoint first. Without it, every concurrent caller
verifies and refreshes an expired token on its own. `getUser` and the permission helpers use the replacement too.

Call it once, right after [Auth.initialize](../classes/Auth.md#initialize). Failures keep or end the session exactly as [Auth.reviveToken](../classes/Auth.md#revivetoken)
does, and a token is only returned while it is still the stored one.

## Parameters

### auth

`Pick`\<[`Auth`](../classes/Auth.md), `"getToken"` \| `"getKeyValue"` \| `"isKeyPresent"` \| `"reviveToken"`\>

The instance to guard, normally `Auth.getInstance()`.

## Returns

`void`
