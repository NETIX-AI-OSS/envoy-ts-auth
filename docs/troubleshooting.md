# Troubleshooting

## `Auth.getInstance()` throws not initialized

- Ensure `Auth.initialize(config)` is called exactly once before any auth call.
- Confirm initialization runs before route guards/components that use auth.

## Redirect loop to login

- Check `LOGIN_PAGE_URL` and `LAUNCHPAD_PAGE_URL` are valid absolute URLs.
- Confirm refresh token is persisted and readable (`refresh` key).
- Verify backend refresh endpoint returns `access` on success.

## `verifyToken()` keeps failing

- Validate `AUTH_BASE_URL` and endpoint paths.
- Confirm token/refresh formats expected by backend.
- Check CORS and cookie settings for browser usage.
- A rejected credential (401/403/404, or a missing refresh token) intentionally
  removes local credentials and redirects to login.
- A failing auth service (429/5xx) or a network error leaves the credentials in
  place and returns the status, so an outage no longer costs users their session.

## Logout does not revoke the backend token

- Set `LOGOUT_ENDPOINT` (normally `/auth/logout/`) only after deploying backend
  access-token and refresh-token revocation support.
- Confirm the endpoint accepts the bearer access token and optional `refresh`
  JSON field. Local credentials are still removed if this request fails.

## Cookies not persisted in browser

- Confirm `COOKIE_SECURE` matches the page: `true` needs a secure context (https, localhost or
  a loopback address); local development over plain http, in particular a dev server opened at
  a LAN or VM address, needs `false`, which switches the cookies to `SameSite=Lax` without
  `Secure`.
- Ensure cookie `domain` is valid for the current host. A browser drops a cookie whose `Domain`
  does not match the page host (for example `Domain=localhost` on `127.0.0.1`); an empty
  `COOKIE_DOMAIN` writes a host-only cookie that is valid on any host.
- Check browser policies around `SameSite=None` + secure cookies.

## Native storage issues

- Set `NATIVE_PLATFORM: true`.
- Confirm AsyncStorage is linked/available in your React Native runtime.

## Debug Checklist

1. Inspect token and refresh presence.
2. Verify endpoint responses (status + body).
3. Validate redirect callback overrides (`ON_LOGIN`, `ON_LOGOUT`).
4. Reproduce with the minimal config from `docs/getting-started.md`.
