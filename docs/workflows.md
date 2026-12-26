# Auth Workflows

This page captures runtime behavior of `envoy-ts-auth` during token checks, refresh attempts, and login/logout transitions.

## Runtime State Diagram

```mermaid
stateDiagram-v2
  [*] --> Ready
  Ready --> CheckingToken: getToken() / verifyToken()
  CheckingToken --> ValidToken: token valid
  CheckingToken --> RefreshFlow: access token missing or verify 401
  CheckingToken --> LoginRedirect: refresh token missing or verify rejected
  CheckingToken --> Ready: verify 408/429/5xx/network, credentials kept
  RefreshFlow --> ValidToken: refresh success
  RefreshFlow --> LoginRedirect: refresh token empty or rejected, credentials cleared
  RefreshFlow --> Ready: refresh 408/429/5xx/network, refresh token kept
  ValidToken --> UserLoaded: getUser()
  UserLoaded --> Ready
  LoginRedirect --> [*]
```

"Rejected" is any error status outside `408`, `429` and `5xx`, or a refresh response
without `access`. A `401` from verify is the exception: it leads to a refresh, not
to login. The access token is dropped before each refresh call, so after
a temporary refresh failure only the refresh token remains, ready for the next
attempt.

The verify transitions show `verifyToken()`. `getToken()` ends the session on a
verify `403` and tries a refresh after every other verify failure.

## Verify + Refresh Sequence

```mermaid
sequenceDiagram
  autonumber
  participant App
  participant Auth
  participant API as Auth API
  participant Store as Cookie/AsyncStorage

  App->>Auth: verifyToken()
  Auth->>Store: has refresh?
  alt no refresh
    Auth->>Store: clear access + refresh
    Auth->>Auth: clear token/user caches + redirect/login callback
    Auth-->>App: failed
  else refresh exists
    Auth->>Store: has token?
    alt no token
      Auth->>Store: drop access
      Auth->>API: refresh(refresh)
      alt refresh ok
        API-->>Auth: access
        Auth->>Store: set token
        Auth-->>App: ok
      else refresh rejected or response without access
        Auth->>Store: clear access + refresh
        Auth->>Auth: clear token/user caches + redirect/login callback
        Auth-->>App: failed
      else refresh 408/429/5xx or network error
        Note over Auth,Store: refresh token kept, no redirect
        Auth-->>App: failed
      end
    else token exists
      Auth->>API: verify(token)
      alt verify ok
        API-->>Auth: ok
        Auth-->>App: ok
      else verify 401
        Auth->>API: refresh(refresh), same outcomes as above
        Auth-->>App: ok, or status 401 when the refresh fails
      else verify 408/429/5xx or network error
        Note over Auth,Store: access + refresh kept, no redirect
        Auth-->>App: status, or failed for a network error
      else verify 403/404 or any other status
        Auth->>Store: clear access + refresh
        Auth->>Auth: clear token/user caches + redirect/login callback
        Auth-->>App: status
      end
    end
  end
```

## Login Sequence

```mermaid
flowchart LR
  A["login(username, password)"] --> B[POST TOKEN_ENDPOINT]
  B --> C{200 + access + refresh?}
  C -- yes --> D[Store token]
  D --> E[Store refresh]
  E --> F[redirectToSourcePage or ON_LOGIN]
  C -- no --> G[return false/undefined]
```

## Logout Sequence

```mermaid
flowchart LR
  A["logout()"] --> B[Capture access and refresh]
  B --> C[Clear cookies or AsyncStorage and memory caches]
  C --> D{LOGOUT_ENDPOINT configured?}
  D -- yes --> E[Best-effort server revocation]
  D -- no --> F[Skip server call]
  E --> G[redirectToLoginPage or ON_LOGOUT]
  F --> G
```

Server revocation does not gate local logout. The client clears local state
before awaiting the optional request, and still redirects when that request
fails. A successful login similarly invalidates the previous account's state
and best-effort revokes its tokens when `LOGOUT_ENDPOINT` is configured.

## Redirect Validation

All redirect targets derived from the `continue` query parameter are validated before use:

```mermaid
flowchart TD
  A[continue URL candidate] --> B{parseable URL?}
  B -- no --> F[fall back to LAUNCHPAD_PAGE_URL]
  B -- yes --> C{protocol == https:?}
  C -- no --> F
  C -- yes --> D{"hostname == BASE_DOMAIN<br/>or single-level subdomain?"}
  D -- no --> F
  D -- yes --> E[use as redirect target]
```

`redirectToLoginPage` additionally only appends `continue` when the current page's hostname matches `CURRENT_APP_DOMAIN`.
