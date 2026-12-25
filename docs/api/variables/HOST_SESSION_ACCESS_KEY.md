[**envoy-ts-auth**](../README.md)

***

[envoy-ts-auth](../README.md) / HOST\_SESSION\_ACCESS\_KEY

# Variable: HOST\_SESSION\_ACCESS\_KEY

> `const` **HOST\_SESSION\_ACCESS\_KEY**: `"nx_access"` = `"nx_access"`

Defined in: [src/index.ts:144](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/d62c22253049808509936e387cdaf63703aea61f/src/index.ts#L144)

This origin's `localStorage` key for the access token in `host-session` mode, for code that handles it
synchronously, such as a sign-in page that receives the token itself. It never holds a refresh token.
