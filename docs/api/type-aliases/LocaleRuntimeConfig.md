[**envoy-ts-auth**](../README.md)

***

[envoy-ts-auth](../README.md) / LocaleRuntimeConfig

# Type Alias: LocaleRuntimeConfig

> **LocaleRuntimeConfig** = `object`

Defined in: [src/locale.ts:76](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/locale.ts#L76)

## Properties

### anonymousEffectiveEndpoint?

> `optional` **anonymousEffectiveEndpoint?**: `string`

Defined in: [src/locale.ts:90](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/locale.ts#L90)

Defaults to `/auth/organization-locale/effective/`.

***

### apiBaseUrl

> **apiBaseUrl**: `string`

Defined in: [src/locale.ts:77](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/locale.ts#L77)

***

### application

> **application**: `string`

Defined in: [src/locale.ts:78](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/locale.ts#L78)

***

### effectiveEndpoint?

> `optional` **effectiveEndpoint?**: `string`

Defined in: [src/locale.ts:86](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/locale.ts#L86)

Defaults to `/api/organization-locale/effective/`.

***

### fallbackLanguage?

> `optional` **fallbackLanguage?**: `string`

Defined in: [src/locale.ts:100](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/locale.ts#L100)

Locale served when a read path is handed an unparseable language, default `"en"`.
Set it to the deployment's own default so a misconfigured organization degrades to
its own language rather than to English.

***

### fetch?

> `optional` **fetch?**: *typeof* `fetch`

Defined in: [src/locale.ts:82](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/locale.ts#L82)

Defaults to global fetch.

***

### getAccessToken

> **getAccessToken**: () => `Promise`\<`string` \| `null`\>

Defined in: [src/locale.ts:80](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/locale.ts#L80)

#### Returns

`Promise`\<`string` \| `null`\>

***

### healthEndpoint?

> `optional` **healthEndpoint?**: `string`

Defined in: [src/locale.ts:84](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/locale.ts#L84)

Defaults to `/healthz/`.

***

### maxCacheEntries?

> `optional` **maxCacheEntries?**: `number`

Defined in: [src/locale.ts:92](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/locale.ts#L92)

Maximum cached identity/application/language entries, default 8.

***

### now?

> `optional` **now?**: () => `number`

Defined in: [src/locale.ts:107](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/locale.ts#L107)

#### Returns

`number`

***

### onInvalidLanguage?

> `optional` **onInvalidLanguage?**: (`language`, `fallback`) => `void`

Defined in: [src/locale.ts:106](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/locale.ts#L106)

Called once per distinct unparseable language code a read path receives. Defaults to
`console.warn`; apps should route it to their error tracker, because this is the only
signal left once the read paths stop throwing.

#### Parameters

##### language

`string`

##### fallback

`string`

#### Returns

`void`

***

### preferenceEndpoint?

> `optional` **preferenceEndpoint?**: `string`

Defined in: [src/locale.ts:88](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/locale.ts#L88)

Defaults to `/auth/me/language/`.

***

### storage

> **storage**: [`LocaleStorage`](../interfaces/LocaleStorage.md)

Defined in: [src/locale.ts:79](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/locale.ts#L79)

***

### storageNamespace?

> `optional` **storageNamespace?**: `string`

Defined in: [src/locale.ts:94](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/locale.ts#L94)

Storage namespace, useful when an app embeds multiple environments.
