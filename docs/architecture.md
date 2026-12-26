# Architecture Notes

## Design Goals

- Keep a small client-side auth abstraction with predictable side effects.
- Keep browser credentials behind a same-origin BFF and support native tokens through platform storage.
- Encapsulate token verification/refresh logic behind simple methods.

## Core Components

- `BffAuth`: browser entrypoint using server-managed HttpOnly sessions.
- `Auth` singleton: token lifecycle entrypoint for native apps and for browser apps that have not moved to a BFF. Browser `Auth` works by default (`BROWSER_SESSION_MODE: "legacy-shared-cookie"`); `Auth.initialize` throws in a browser only in `bff-only` mode.
- Storage adapter behavior:
  - Browser with `BffAuth`: no token storage; same-origin BFF cookies are inaccessible to JavaScript.
  - Browser with `Auth`: `token`/`refresh` cookies on `COOKIE_DOMAIN` in `legacy-shared-cookie` mode; only the access token, in `localStorage` (`nx_access`), in `host-session` mode.
  - Native: `@react-native-async-storage/async-storage`, or the `NATIVE_STORAGE` adapter when set
- Network calls: direct `fetch` to token, verify, and refresh endpoints (configurable via `TOKEN_ENDPOINT`, `VERIFY_ENDPOINT`, `REFRESH_ENDPOINT`), and user endpoint (hard-coded to `AUTH_BASE_URL + /auth/me/`).
- `LocaleRuntime`: an optional, framework-neutral organization locale client
  with injected token, fetch, and async storage providers. Its cache is scoped
  by API origin, application, user, organization, and language.

## Request/Cache Model

```mermaid
flowchart TD
  A[Public API call] --> B{cached token/user fresh?}
  B -- yes --> C{Stored token still matches cache?}
  C -- yes --> G[Return cached value]
  C -- no --> D
  B -- no --> D[Read storage]
  D --> E[Verify or refresh]
  E --> F[Persist token/user cache]
  F --> G[Return value]
```

`guardTokenRefresh(auth)` is an opt-in layer over `getToken()`, off by default:

- Concurrent callers share one lookup instead of each verifying and refreshing.
- A token whose `exp` is near goes straight to refresh. A token with no readable `exp`, or a
  runtime without `atob`, falls back to verification.
- After the shared lookup, each caller compares the result with storage. After an account switch
  it looks up once more; after a logout it returns `null`.
- Failures are classified by `reviveToken()`, as in the Failure Model below.

## Redirect Model

- `redirectToLoginPage()`:
  - Uses `ON_LOGOUT` callback when provided.
  - Else redirects to `LOGIN_PAGE_URL`, adding `continue` only when the current URL is on the configured app host and passes redirect validation.
  - No-ops once a redirect is under way, so concurrent callers produce one navigation, and no-ops when `LOGIN_PAGE_URL` is the page already showing (same origin and path), so a login app pointed at itself cannot loop.
  - That de-duplication covers involuntary redirects only. `login()` and `logout()` re-arm it, so a deliberate `logout()` always redirects; `redirectToSourcePage()` and `isLoggedIn()` never consult it.
- `redirectToSourcePage()`:
  - Uses `ON_LOGIN` callback when provided.
  - Else, in a browser, redirects to a validated `continue` URL or `LAUNCHPAD_PAGE_URL`. Native platforms do nothing.
- `isLoggedIn()` follows the same redirect rule with a valid token, but never calls `ON_LOGIN`.

## Boundaries

- Library scope: token lifecycle, user/group/permission fetch helpers, redirect orchestration.
- Locale scope: health-gated effective-locale retrieval, conditional requests,
  bounded persistence, offline preference replay, and session isolation hooks.
- Out of scope: backend auth policy, token issuance rules, route-level authorization frameworks.
- Out of scope: i18n rendering, React lifecycle integration, AppState/network
  subscriptions, and tenant-discovery authorization.

## Failure Model

- A token is returned only after successful verification or refresh.
- Verification/refresh failures are classified before anything is discarded:
  - Terminal (no refresh token, an empty refresh token, or a 401/403/404 from the
    auth service) clears access, refresh, token cache, and user cache, then
    redirects to login.
  - Transient (429/5xx or a network error) keeps every credential and returns the
    status, because a refresh token valid for hours has not been judged yet.
- A business API `401` clears session state; a `403` remains an authorization
  result and does not force logout.
- Server-side logout is optional and best effort. Backend services and Envoy
  must continue to enforce token validity and permissions independently.
