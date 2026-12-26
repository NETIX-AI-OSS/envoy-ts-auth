[**envoy-ts-auth**](../README.md)

***

[envoy-ts-auth](../README.md) / HOST\_SESSION\_ACCESS\_KEY

# Variable: HOST\_SESSION\_ACCESS\_KEY

> `const` **HOST\_SESSION\_ACCESS\_KEY**: `"nx_access"` = `"nx_access"`

Defined in: [src/index.ts:134](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/5e0322b8dd0a308c604d109e9b62a968838cdb39/src/index.ts#L134)

This origin's `localStorage` key for the access token in `host-session` mode, for code that handles it
synchronously, such as a sign-in page that receives the token itself. It never holds a refresh token.
