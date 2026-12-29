[**envoy-ts-auth**](../README.md)

***

[envoy-ts-auth](../README.md) / NativeTokenStorage

# Type Alias: NativeTokenStorage

> **NativeTokenStorage** = `object`

Defined in: [src/index.ts:109](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L109)

Where a native app keeps the access and refresh tokens, see [AuthConfig.NATIVE\_STORAGE](AuthConfig.md#native_storage).
AsyncStorage satisfies it; so does a small wrapper around a Keychain/Keystore store such as
`expo-secure-store` (`getItemAsync`, `setItemAsync`, `deleteItemAsync`).

## Methods

### getItem()

> **getItem**(`key`): `Promise`\<`string` \| `null` \| `undefined`\>

Defined in: [src/index.ts:111](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L111)

Returns the stored value, or `null`/`undefined` when the key is absent.

#### Parameters

##### key

`string`

#### Returns

`Promise`\<`string` \| `null` \| `undefined`\>

***

### removeItem()

> **removeItem**(`key`): `Promise`\<`void`\>

Defined in: [src/index.ts:113](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L113)

#### Parameters

##### key

`string`

#### Returns

`Promise`\<`void`\>

***

### setItem()

> **setItem**(`key`, `value`): `Promise`\<`void`\>

Defined in: [src/index.ts:112](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L112)

#### Parameters

##### key

`string`

##### value

`string`

#### Returns

`Promise`\<`void`\>
