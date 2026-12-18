[**envoy-ts-auth**](../README.md)

***

[envoy-ts-auth](../README.md) / AuthConfig

# Type Alias: AuthConfig

> **AuthConfig** = `object`

Defined in: src/index.ts:169

Configuration object for authentication.

## Properties

### ~~ALLOW\_INSECURE\_BROWSER\_TOKEN\_STORAGE?~~

> `optional` **ALLOW\_INSECURE\_BROWSER\_TOKEN\_STORAGE?**: `boolean`

Defined in: src/index.ts:226

#### Deprecated

Use `BROWSER_SESSION_MODE`. Retained so upgrading this library
cannot break applications during the coordinated BFF migration.

***

### AUTH\_BASE\_URL

> **AUTH\_BASE\_URL**: `string`

Defined in: src/index.ts:190

Base URL for authentication API

***

### BASE\_DOMAIN

> **BASE\_DOMAIN**: `string`

Defined in: src/index.ts:184

Base hostname allowed for redirects

***

### BROWSER\_SESSION\_MODE?

> `optional` **BROWSER\_SESSION\_MODE?**: [`BrowserSessionMode`](BrowserSessionMode.md)

Defined in: src/index.ts:217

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

Defined in: src/index.ts:182

Domain for the cookie

***

### COOKIE\_REFRESH\_TTL

> **COOKIE\_REFRESH\_TTL**: `string`

Defined in: src/index.ts:173

Refresh token cookie time-to-live (in seconds)

***

### COOKIE\_SECURE

> **COOKIE\_SECURE**: `boolean`

Defined in: src/index.ts:180

Whether the session cookies carry `Secure` (and with it `SameSite=None`). Keep `true`
deployed. `false` writes plain `SameSite=Lax` cookies, which any page can store, use it
for local development over plain http, where a dev server opened at a LAN or VM address
cannot store a `Secure` cookie at all.

***

### COOKIE\_TOKEN\_TTL

> **COOKIE\_TOKEN\_TTL**: `string`

Defined in: src/index.ts:171

Token cookie time-to-live (in seconds)

***

### CURRENT\_APP\_DOMAIN

> **CURRENT\_APP\_DOMAIN**: `string`

Defined in: src/index.ts:186

Current app hostname used when preserving redirects

***

### LAUNCHPAD\_PAGE\_URL

> **LAUNCHPAD\_PAGE\_URL**: `string`

Defined in: src/index.ts:192

URL for the launchpad page

***

### LOGIN\_PAGE\_URL

> **LOGIN\_PAGE\_URL**: `string`

Defined in: src/index.ts:188

URL for the login page

***

### LOGOUT\_ENDPOINT?

> `optional` **LOGOUT\_ENDPOINT?**: `string`

Defined in: src/index.ts:200

Optional endpoint for revoking the server-side session during logout

***

### NATIVE\_PLATFORM?

> `optional` **NATIVE\_PLATFORM?**: `boolean`

Defined in: src/index.ts:202

Set to true if running on a native platform

***

### ON\_LOGIN?

> `optional` **ON\_LOGIN?**: () => `void`

Defined in: src/index.ts:228

Callback for login event

#### Returns

`void`

***

### ON\_LOGOUT?

> `optional` **ON\_LOGOUT?**: () => `void`

Defined in: src/index.ts:230

Callback for logout event

#### Returns

`void`

***

### REFRESH\_ENDPOINT

> **REFRESH\_ENDPOINT**: `string`

Defined in: src/index.ts:194

Endpoint for refreshing tokens

***

### SESSION\_LOGOUT\_ENDPOINT?

> `optional` **SESSION\_LOGOUT\_ENDPOINT?**: `string`

Defined in: src/index.ts:221

`host-session`: ends the browser session for every app. Default `/auth/session/logout/`.

***

### SESSION\_TOKEN\_ENDPOINT?

> `optional` **SESSION\_TOKEN\_ENDPOINT?**: `string`

Defined in: src/index.ts:219

`host-session`: exchanges the auth host's session cookie for an access token. Default `/auth/session/token/`.

***

### TOKEN\_ENDPOINT

> **TOKEN\_ENDPOINT**: `string`

Defined in: src/index.ts:198

Endpoint for obtaining tokens

***

### VERIFY\_ENDPOINT

> **VERIFY\_ENDPOINT**: `string`

Defined in: src/index.ts:196

Endpoint for verifying tokens
