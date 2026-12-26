[**envoy-ts-auth**](../README.md)

***

[envoy-ts-auth](../README.md) / Auth

# Class: Auth

Defined in: [src/index.ts:247](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L247)

Singleton class for authentication and authorization utilities, call [Auth.initialize](#initialize) once, then [Auth.getInstance](#getinstance) for all methods.

## Methods

### allCookies()

> **allCookies**(): `Record`\<`string`, `string`\>

Defined in: [src/index.ts:407](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L407)

Returns all cookies as an object. Not available on native platforms.

#### Returns

`Record`\<`string`, `string`\>

Object of cookie key-value pairs or message if unavailable.

***

### clearCookies()

> **clearCookies**(): `Promise`\<`void`\>

Defined in: [src/index.ts:488](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L488)

Clears authentication cookies or AsyncStorage tokens.

#### Returns

`Promise`\<`void`\>

***

### getGroups()

> **getGroups**(): `Promise`\<`string`[] \| `undefined`\>

Defined in: [src/index.ts:683](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L683)

Gets the groups for the current user.

#### Returns

`Promise`\<`string`[] \| `undefined`\>

Array of group names or empty array.

***

### getKeyValue()

> **getKeyValue**(`key`): `Promise`\<`string` \| `null`\>

Defined in: [src/index.ts:453](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L453)

Gets the value for a key from storage (cookie or AsyncStorage).

#### Parameters

##### key

`string`

The key to retrieve.

#### Returns

`Promise`\<`string` \| `null`\>

The value, or null if it is not found or native storage cannot be read.

***

### getPermissions()

> **getPermissions**(): `Promise`\<`string`[] \| `undefined`\>

Defined in: [src/index.ts:633](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L633)

Gets the permissions for the current user.

#### Returns

`Promise`\<`string`[] \| `undefined`\>

Array of permissions or empty array.

***

### getToken()

> **getToken**(): `Promise`\<`string` \| `null`\>

Defined in: [src/index.ts:701](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L701)

Gets the current access token from storage or API.

#### Returns

`Promise`\<`string` \| `null`\>

The access token string or null.

***

### getUser()

> **getUser**(): `Promise`\<`any`\>

Defined in: [src/index.ts:571](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L571)

Gets the current user from the API or cache; only a 401 triggers the login redirect, other failures (403/429/5xx) resolve to `null`.

#### Returns

`Promise`\<`any`\>

The user object or null if not found.

***

### hasAllPermissions()

> **hasAllPermissions**(`codenames`): `Promise`\<`boolean`\>

Defined in: [src/index.ts:674](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L674)

Whether the current user holds ALL of the given permission codenames.

#### Parameters

##### codenames

readonly `string`[]

#### Returns

`Promise`\<`boolean`\>

***

### hasAnyPermission()

> **hasAnyPermission**(`codenames`): `Promise`\<`boolean`\>

Defined in: [src/index.ts:666](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L666)

Whether the current user holds ANY of the given permission codenames.

#### Parameters

##### codenames

readonly `string`[]

#### Returns

`Promise`\<`boolean`\>

***

### hasPermission()

> **hasPermission**(`codename`): `Promise`\<`boolean`\>

Defined in: [src/index.ts:658](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L658)

Whether the current user holds the given permission codename.

#### Parameters

##### codename

`string`

Canonical bare permission codename (e.g. "gateway-config-apply").

#### Returns

`Promise`\<`boolean`\>

***

### isKeyPresent()

> **isKeyPresent**(`key`): `Promise`\<`boolean`\>

Defined in: [src/index.ts:429](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L429)

Checks whether a given key is present in the storage (cookie or AsyncStorage).

#### Parameters

##### key

`string`

The key to check for presence.

#### Returns

`Promise`\<`boolean`\>

A promise that resolves to `true` if the key is present, otherwise `false`.

***

### isLoggedIn()

> **isLoggedIn**(): `Promise`\<`boolean`\>

Defined in: [src/index.ts:1116](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L1116)

Checks if logged in; on web, a valid token also triggers a redirect to `continue` or `LAUNCHPAD_PAGE_URL` (side-effect, for login/guard pages).

#### Returns

`Promise`\<`boolean`\>

True if logged in, false otherwise.

#### Throws

If unable to check login status.

***

### login()

> **login**(`username`, `password`): `Promise`\<`boolean` \| `undefined`\>

Defined in: [src/index.ts:1055](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L1055)

Logs in the user with username and password.

#### Parameters

##### username

`string`

The username.

##### password

`string`

The password.

#### Returns

`Promise`\<`boolean` \| `undefined`\>

True if login successful, false otherwise.

***

### logout()

> **logout**(): `Promise`\<`void`\>

Defined in: [src/index.ts:1021](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L1021)

Logs out the user: clears local storage, best-effort revokes the server session, then always redirects to login, even when an expiry redirect already fired.

#### Returns

`Promise`\<`void`\>

***

### redirectToLoginPage()

> **redirectToLoginPage**(): `void`

Defined in: [src/index.ts:517](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L517)

Redirects the user to the login page or calls ON_LOGOUT callback; a no-op once a redirect is under way, or when the login page is the page already showing.

#### Returns

`void`

***

### redirectToSourcePage()

> **redirectToSourcePage**(): `void`

Defined in: [src/index.ts:548](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L548)

Redirects the user to the source page or calls ON_LOGIN callback.

#### Returns

`void`

***

### reviveToken()

> **reviveToken**(): `Promise`\<`any`\>

Defined in: [src/index.ts:753](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L753)

Attempts to revive the access token using the refresh token; a missing or rejected refresh token ends the session and redirects, while a server or network failure keeps it for a later attempt.

#### Returns

`Promise`\<`any`\>

The new access token or error status/message.

***

### setKeyValue()

> **setKeyValue**(`data`): `Promise`\<`void`\>

Defined in: [src/index.ts:470](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L470)

Sets a key-value pair in storage (cookie or AsyncStorage).

#### Parameters

##### data

[`KeyVal`](../type-aliases/KeyVal.md)

The key, value, and optional maxAge.

#### Returns

`Promise`\<`void`\>

***

### verifyToken()

> **verifyToken**(): `Promise`\<\{ `message`: `string`; `status`: `string`; \} \| \{ `message?`: `undefined`; `status`: `string`; \} \| \{ `message?`: `undefined`; `status`: `number`; \}\>

Defined in: [src/index.ts:942](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L942)

Verifies the current access token, revives if needed; classifies failures exactly as [Auth.reviveToken](#revivetoken) does.

#### Returns

`Promise`\<\{ `message`: `string`; `status`: `string`; \} \| \{ `message?`: `undefined`; `status`: `string`; \} \| \{ `message?`: `undefined`; `status`: `number`; \}\>

Status object indicating result.

***

### getInstance()

> `static` **getInstance**(): `Auth`

Defined in: [src/index.ts:292](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L292)

Returns the singleton Auth instance.

#### Returns

`Auth`

The Auth instance.

#### Throws

If Auth is not initialized.

***

### initialize()

> `static` **initialize**(`config`): `void`

Defined in: [src/index.ts:273](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L273)

Initializes the Auth singleton with the given configuration; must be called before any other Auth method.

#### Parameters

##### config

[`AuthConfig`](../type-aliases/AuthConfig.md)

The authentication configuration object.

#### Returns

`void`

#### Throws

If already initialized or config is invalid.

***

### reset()

> `static` **reset**(): `void`

Defined in: [src/index.ts:300](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L300)

Resets the Auth singleton so it can be re-initialized (for tests/reconfiguration).

#### Returns

`void`
