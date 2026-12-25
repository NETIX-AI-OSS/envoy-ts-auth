[**envoy-ts-auth**](../README.md)

***

[envoy-ts-auth](../README.md) / NativeTokenStorage

# Type Alias: NativeTokenStorage

> **NativeTokenStorage** = `object`

Defined in: [src/index.ts:114](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/d62c22253049808509936e387cdaf63703aea61f/src/index.ts#L114)

Where a native app keeps the access and refresh tokens, see [AuthConfig.NATIVE\_STORAGE](AuthConfig.md#native_storage).
AsyncStorage satisfies it; so does a small wrapper around a Keychain/Keystore store such as
`expo-secure-store` (`getItemAsync`, `setItemAsync`, `deleteItemAsync`).

## Methods

### getItem()

> **getItem**(`key`): `Promise`\<`string` \| `null` \| `undefined`\>

Defined in: [src/index.ts:116](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/d62c22253049808509936e387cdaf63703aea61f/src/index.ts#L116)

Returns the stored value, or `null`/`undefined` when the key is absent.

#### Parameters

##### key

`string`

#### Returns

`Promise`\<`string` \| `null` \| `undefined`\>

***

### removeItem()

> **removeItem**(`key`): `Promise`\<`void`\>

Defined in: [src/index.ts:118](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/d62c22253049808509936e387cdaf63703aea61f/src/index.ts#L118)

#### Parameters

##### key

`string`

#### Returns

`Promise`\<`void`\>

***

### setItem()

> **setItem**(`key`, `value`): `Promise`\<`void`\>

Defined in: [src/index.ts:117](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/d62c22253049808509936e387cdaf63703aea61f/src/index.ts#L117)

#### Parameters

##### key

`string`

##### value

`string`

#### Returns

`Promise`\<`void`\>
