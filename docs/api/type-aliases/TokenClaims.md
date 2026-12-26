[**envoy-ts-auth**](../README.md)

***

[envoy-ts-auth](../README.md) / TokenClaims

# Type Alias: TokenClaims

> **TokenClaims** = `object`

Defined in: [src/token-guard.ts:10](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/token-guard.ts#L10)

Claims read from a JWT without checking its signature, see [readClaims](../functions/readClaims.md).

## Indexable

> \[`claim`: `string`\]: `unknown`

## Properties

### exp?

> `optional` **exp?**: `unknown`

Defined in: [src/token-guard.ts:12](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/token-guard.ts#L12)

Expiry, in seconds since the epoch when it is a number.

***

### iat?

> `optional` **iat?**: `unknown`

Defined in: [src/token-guard.ts:14](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/token-guard.ts#L14)

Issue time, in seconds since the epoch when it is a number.
