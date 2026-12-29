[**envoy-ts-auth**](../README.md)

***

[envoy-ts-auth](../README.md) / BffAuth

# Class: BffAuth

Defined in: [src/bff.ts:24](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/bff.ts#L24)

## Constructors

### Constructor

> **new BffAuth**(`config`): `BffAuth`

Defined in: [src/bff.ts:37](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/bff.ts#L37)

#### Parameters

##### config

[`BffAuthConfig`](../type-aliases/BffAuthConfig.md)

#### Returns

`BffAuth`

## Methods

### bootstrap()

> **bootstrap**\<`T`\>(): `Promise`\<[`BffSession`](../type-aliases/BffSession.md)\<`T`\>\>

Defined in: [src/bff.ts:133](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/bff.ts#L133)

Restores application state after the BFF callback has created its host-only session.

#### Type Parameters

##### T

`T` = `Record`\<`string`, `unknown`\>

#### Returns

`Promise`\<[`BffSession`](../type-aliases/BffSession.md)\<`T`\>\>

***

### getAuthorizationUrl()

> **getAuthorizationUrl**(`returnTo?`): `URL`

Defined in: [src/bff.ts:93](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/bff.ts#L93)

Builds the same-origin entry point for authorization-code login. The BFF
must generate and retain state and the PKCE verifier before it
redirects to the identity provider. No OAuth secret is stored in the browser.

#### Parameters

##### returnTo?

`string`

#### Returns

`URL`

***

### getOAuthCallbackUrl()

> **getOAuthCallbackUrl**(): `URL`

Defined in: [src/bff.ts:107](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/bff.ts#L107)

The same-origin callback URL to register for this application at the identity provider.

#### Returns

`URL`

***

### getUser()

> **getUser**\<`T`\>(): `Promise`\<`T` \| `null`\>

Defined in: [src/bff.ts:125](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/bff.ts#L125)

#### Type Parameters

##### T

`T` = `Record`\<`string`, `unknown`\>

#### Returns

`Promise`\<`T` \| `null`\>

***

### login()

> **login**(`username`, `password`): `Promise`\<`boolean`\>

Defined in: [src/bff.ts:111](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/bff.ts#L111)

#### Parameters

##### username

`string`

##### password

`string`

#### Returns

`Promise`\<`boolean`\>

***

### logout()

> **logout**(): `Promise`\<`void`\>

Defined in: [src/bff.ts:139](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/bff.ts#L139)

#### Returns

`Promise`\<`void`\>

***

### request()

> **request**(`input`, `init?`): `Promise`\<`Response`\>

Defined in: [src/bff.ts:78](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/bff.ts#L78)

#### Parameters

##### input

`string` \| `URL`

##### init?

`RequestInit` = `{}`

#### Returns

`Promise`\<`Response`\>

***

### startAuthorizationCodeLogin()

> **startAuthorizationCodeLogin**(`returnTo?`): `void`

Defined in: [src/bff.ts:100](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/bff.ts#L100)

Starts one-point login. An existing central IdP session avoids another password prompt.

#### Parameters

##### returnTo?

`string`

#### Returns

`void`

***

### verifySession()

> **verifySession**(): `Promise`\<`boolean`\>

Defined in: [src/bff.ts:120](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/bff.ts#L120)

#### Returns

`Promise`\<`boolean`\>
