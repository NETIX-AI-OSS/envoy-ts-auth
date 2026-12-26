[**envoy-ts-auth**](../README.md)

***

[envoy-ts-auth](../README.md) / readClaims

# Function: readClaims()

> **readClaims**(`token`): [`TokenClaims`](../type-aliases/TokenClaims.md) \| `null`

Defined in: [src/token-guard.ts:24](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/token-guard.ts#L24)

Reads a JWT's claims without verifying the signature, so use them for hints such as expiry or a cache key, never to grant access.

## Parameters

### token

`string`

The encoded JWT.

## Returns

[`TokenClaims`](../type-aliases/TokenClaims.md) \| `null`

The claims, or `null` for a token that is not a readable JWT or a runtime without `atob`. Non-ASCII text in a claim is not decoded.
