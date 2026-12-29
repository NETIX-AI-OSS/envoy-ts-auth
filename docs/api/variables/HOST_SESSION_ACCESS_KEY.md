[**envoy-ts-auth**](../README.md)

***

[envoy-ts-auth](../README.md) / HOST\_SESSION\_ACCESS\_KEY

# Variable: HOST\_SESSION\_ACCESS\_KEY

> `const` **HOST\_SESSION\_ACCESS\_KEY**: `"nx_access"` = `"nx_access"`

Defined in: [src/index.ts:129](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/c083a3d2f56b8a047423bfd6cc8841e24617e815/src/index.ts#L129)

This origin's `localStorage` key for the access token in `host-session` mode, for code that handles it
synchronously, such as a sign-in page that receives the token itself. It never holds a refresh token.
