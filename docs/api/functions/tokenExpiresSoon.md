[**envoy-ts-auth**](../README.md)

***

[envoy-ts-auth](../README.md) / tokenExpiresSoon

# Function: tokenExpiresSoon()

> **tokenExpiresSoon**(`token`, `nowMs?`): `boolean`

Defined in: [src/token-guard.ts:44](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/token-guard.ts#L44)

Whether a JWT has expired or expires within 60 seconds (half its lifetime, when that is shorter).

## Parameters

### token

`string`

The encoded JWT.

### nowMs?

`number` = `...`

The time to judge against, in milliseconds. Default `Date.now()`.

## Returns

`boolean`

`false` for a token with no readable `exp`, which is left to the server to judge.
