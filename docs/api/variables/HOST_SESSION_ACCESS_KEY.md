[**envoy-ts-auth**](../README.md)

***

[envoy-ts-auth](../README.md) / HOST\_SESSION\_ACCESS\_KEY

# Variable: HOST\_SESSION\_ACCESS\_KEY

> `const` **HOST\_SESSION\_ACCESS\_KEY**: `"nx_access"` = `"nx_access"`

Defined in: [src/index.ts:144](https://github.com/NETIX-AI-OSS/envoy-ts-auth/blob/d8cdfa68c56059874969015c87d297487959fab2/src/index.ts#L144)

This origin's `localStorage` key for the access token in `host-session` mode, for code that handles it
synchronously, such as a sign-in page that receives the token itself. It never holds a refresh token.
