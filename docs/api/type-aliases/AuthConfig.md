[**envoy-ts-auth**](../README.md)

***

[envoy-ts-auth](../README.md) / AuthConfig

# Type Alias: AuthConfig

> **AuthConfig** = `object`

Defined in: [src/index.ts:172](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L172)

Configuration object for authentication.

## Properties

### ~~ALLOW\_INSECURE\_BROWSER\_TOKEN\_STORAGE?~~

> `optional` **ALLOW\_INSECURE\_BROWSER\_TOKEN\_STORAGE?**: `boolean`

Defined in: [src/index.ts:236](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L236)

#### Deprecated

Use `BROWSER_SESSION_MODE`. Retained so upgrading this library
cannot break applications during the coordinated BFF migration.

***

### AUTH\_BASE\_URL

> **AUTH\_BASE\_URL**: `string`

Defined in: [src/index.ts:193](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L193)

Base URL for authentication API

***

### BASE\_DOMAIN

> **BASE\_DOMAIN**: `string`

Defined in: [src/index.ts:187](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L187)

Base hostname allowed for redirects

***

### BROWSER\_SESSION\_MODE?

> `optional` **BROWSER\_SESSION\_MODE?**: [`BrowserSessionMode`](BrowserSessionMode.md)

Defined in: [src/index.ts:227](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L227)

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

Defined in: [src/index.ts:185](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L185)

Domain for the cookie

***

### COOKIE\_REFRESH\_TTL

> **COOKIE\_REFRESH\_TTL**: `string`

Defined in: [src/index.ts:176](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L176)

Refresh token cookie time-to-live (in seconds)

***

### COOKIE\_SECURE

> **COOKIE\_SECURE**: `boolean`

Defined in: [src/index.ts:183](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L183)

Whether the session cookies carry `Secure` (and with it `SameSite=None`). Keep `true`
deployed. `false` writes plain `SameSite=Lax` cookies, which any page can store, use it
for local development over plain http, where a dev server opened at a LAN or VM address
cannot store a `Secure` cookie at all.

***

### COOKIE\_TOKEN\_TTL

> **COOKIE\_TOKEN\_TTL**: `string`

Defined in: [src/index.ts:174](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L174)

Token cookie time-to-live (in seconds)

***

### CURRENT\_APP\_DOMAIN

> **CURRENT\_APP\_DOMAIN**: `string`

Defined in: [src/index.ts:189](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L189)

Current app hostname used when preserving redirects

***

### LAUNCHPAD\_PAGE\_URL

> **LAUNCHPAD\_PAGE\_URL**: `string`

Defined in: [src/index.ts:195](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L195)

URL for the launchpad page

***

### LOGIN\_PAGE\_URL

> **LOGIN\_PAGE\_URL**: `string`

Defined in: [src/index.ts:191](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L191)

URL for the login page

***

### LOGOUT\_ENDPOINT?

> `optional` **LOGOUT\_ENDPOINT?**: `string`

Defined in: [src/index.ts:203](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L203)

Optional endpoint for revoking the server-side session during logout

***

### NATIVE\_PLATFORM?

> `optional` **NATIVE\_PLATFORM?**: `boolean`

Defined in: [src/index.ts:205](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L205)

Set to true if running on a native platform

***

### NATIVE\_STORAGE?

> `optional` **NATIVE\_STORAGE?**: [`NativeTokenStorage`](NativeTokenStorage.md)

Defined in: [src/index.ts:212](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L212)

Native token store, used only when `NATIVE_PLATFORM` is true. Defaults to AsyncStorage,
which is unencrypted app storage that device backups include; pass a Keychain/Keystore-backed
store (for example `expo-secure-store` behind [NativeTokenStorage](NativeTokenStorage.md)) to keep the tokens
out of plain storage. Moving tokens an older build left in AsyncStorage is the app's job.

***

### ON\_LOGIN?

> `optional` **ON\_LOGIN?**: () => `void`

Defined in: [src/index.ts:238](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L238)

Callback for login event

#### Returns

`void`

***

### ON\_LOGOUT?

> `optional` **ON\_LOGOUT?**: () => `void`

Defined in: [src/index.ts:240](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L240)

Callback for logout event

#### Returns

`void`

***

### REFRESH\_ENDPOINT

> **REFRESH\_ENDPOINT**: `string`

Defined in: [src/index.ts:197](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L197)

Endpoint for refreshing tokens

***

### SESSION\_LOGOUT\_ENDPOINT?

> `optional` **SESSION\_LOGOUT\_ENDPOINT?**: `string`

Defined in: [src/index.ts:231](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L231)

`host-session`: ends the browser session for every app. Default `/auth/session/logout/`.

***

### SESSION\_TOKEN\_ENDPOINT?

> `optional` **SESSION\_TOKEN\_ENDPOINT?**: `string`

Defined in: [src/index.ts:229](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L229)

`host-session`: exchanges the auth host's session cookie for an access token. Default `/auth/session/token/`.

***

### TOKEN\_ENDPOINT

> **TOKEN\_ENDPOINT**: `string`

Defined in: [src/index.ts:201](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L201)

Endpoint for obtaining tokens

***

### VERIFY\_ENDPOINT

> **VERIFY\_ENDPOINT**: `string`

Defined in: [src/index.ts:199](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L199)

Endpoint for verifying tokens
