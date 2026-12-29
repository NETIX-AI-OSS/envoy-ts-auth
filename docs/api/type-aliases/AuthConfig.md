[**envoy-ts-auth**](../README.md)

***

[envoy-ts-auth](../README.md) / AuthConfig

# Type Alias: AuthConfig

> **AuthConfig** = `object`

Defined in: [src/index.ts:167](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L167)

Configuration object for authentication.

## Properties

### AUTH\_BASE\_URL

> **AUTH\_BASE\_URL**: `string`

Defined in: [src/index.ts:188](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L188)

Base URL for authentication API

***

### BASE\_DOMAIN

> **BASE\_DOMAIN**: `string`

Defined in: [src/index.ts:182](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L182)

Base hostname allowed for redirects

***

### BROWSER\_SESSION\_MODE?

> `optional` **BROWSER\_SESSION\_MODE?**: [`BrowserSessionMode`](BrowserSessionMode.md)

Defined in: [src/index.ts:222](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L222)

Browser migration control. `legacy-shared-cookie` (the default) preserves
one-point login for existing applications by reading and writing the
JavaScript `token`/`refresh` cookies on `COOKIE_DOMAIN`.

`host-session` keeps no credential that another host can read: the refresh
token stays in user-management's HttpOnly cookie on its own host, and the
app keeps only its access token, in this origin's `localStorage`. A new
access token comes from `SESSION_TOKEN_ENDPOINT` (credentialed, preflighted).
`COOKIE_DOMAIN` is then used only to delete the legacy cookies on logout.

Set `bff-only` only after the application has moved all API traffic and
login bootstrap to BffAuth. Native platforms ignore this setting.

***

### COOKIE\_DOMAIN

> **COOKIE\_DOMAIN**: `string`

Defined in: [src/index.ts:180](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L180)

Domain for the cookie

***

### COOKIE\_REFRESH\_TTL

> **COOKIE\_REFRESH\_TTL**: `string`

Defined in: [src/index.ts:171](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L171)

Refresh token cookie time-to-live (in seconds)

***

### COOKIE\_SECURE

> **COOKIE\_SECURE**: `boolean`

Defined in: [src/index.ts:178](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L178)

Whether the session cookies carry `Secure` (and with it `SameSite=None`). Keep `true`
deployed. `false` writes plain `SameSite=Lax` cookies, which any page can store, use it
for local development over plain http, where a dev server opened at a LAN or VM address
cannot store a `Secure` cookie at all.

***

### COOKIE\_TOKEN\_TTL

> **COOKIE\_TOKEN\_TTL**: `string`

Defined in: [src/index.ts:169](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L169)

Token cookie time-to-live (in seconds)

***

### CURRENT\_APP\_DOMAIN

> **CURRENT\_APP\_DOMAIN**: `string`

Defined in: [src/index.ts:184](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L184)

Current app hostname used when preserving redirects

***

### LAUNCHPAD\_PAGE\_URL

> **LAUNCHPAD\_PAGE\_URL**: `string`

Defined in: [src/index.ts:190](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L190)

URL for the launchpad page

***

### LOGIN\_PAGE\_URL

> **LOGIN\_PAGE\_URL**: `string`

Defined in: [src/index.ts:186](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L186)

URL for the login page

***

### LOGOUT\_ENDPOINT?

> `optional` **LOGOUT\_ENDPOINT?**: `string`

Defined in: [src/index.ts:198](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L198)

Optional endpoint for revoking the server-side session during logout

***

### NATIVE\_PLATFORM?

> `optional` **NATIVE\_PLATFORM?**: `boolean`

Defined in: [src/index.ts:200](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L200)

Set to true if running on a native platform

***

### NATIVE\_STORAGE?

> `optional` **NATIVE\_STORAGE?**: [`NativeTokenStorage`](NativeTokenStorage.md)

Defined in: [src/index.ts:207](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L207)

Native token store, used only when `NATIVE_PLATFORM` is true. Defaults to AsyncStorage,
which is unencrypted app storage that device backups include; pass a Keychain/Keystore-backed
store (for example `expo-secure-store` behind [NativeTokenStorage](NativeTokenStorage.md)) to keep the tokens
out of plain storage. Moving tokens an older build left in AsyncStorage is the app's job.

***

### ON\_LOGIN?

> `optional` **ON\_LOGIN?**: () => `void`

Defined in: [src/index.ts:228](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L228)

Callback for login event

#### Returns

`void`

***

### ON\_LOGOUT?

> `optional` **ON\_LOGOUT?**: () => `void`

Defined in: [src/index.ts:230](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L230)

Callback for logout event

#### Returns

`void`

***

### REFRESH\_ENDPOINT

> **REFRESH\_ENDPOINT**: `string`

Defined in: [src/index.ts:192](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L192)

Endpoint for refreshing tokens

***

### SESSION\_LOGOUT\_ENDPOINT?

> `optional` **SESSION\_LOGOUT\_ENDPOINT?**: `string`

Defined in: [src/index.ts:226](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L226)

`host-session`: ends the browser session for every app. Default `/auth/session/logout/`.

***

### SESSION\_TOKEN\_ENDPOINT?

> `optional` **SESSION\_TOKEN\_ENDPOINT?**: `string`

Defined in: [src/index.ts:224](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L224)

`host-session`: exchanges the auth host's session cookie for an access token. Default `/auth/session/token/`.

***

### TOKEN\_ENDPOINT

> **TOKEN\_ENDPOINT**: `string`

Defined in: [src/index.ts:196](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L196)

Endpoint for obtaining tokens

***

### VERIFY\_ENDPOINT

> **VERIFY\_ENDPOINT**: `string`

Defined in: [src/index.ts:194](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L194)

Endpoint for verifying tokens
