# Norilu TypeScript SDKs

Monorepo publishing the official Norilu TypeScript packages:

| Package          | Path                                   | Purpose                                                                                                 |
| ---------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `@norilu/client` | [`packages/client`](./packages/client) | DOM-free browser thread client, SSE streaming, approvals, and `NoriluTheme` resolver                    |
| `@norilu/server` | [`packages/server`](./packages/server) | Server SDK (`nrl_sk_...`) for runs, threads, approvals, and short-lived `nrl_bt_...` browser tokens     |
| `@norilu/react`  | [`packages/react`](./packages/react)   | `<NoriluProvider>` (`theme` or `theme="space"`), `useAgentThread`, and host-adaptable `<AgentThread />` |

## Development

```bash
npm ci
npm run check
npm run pack:check
```

## Publishing

The initial public release is `0.1.0`. All three packages use the same release
version; React depends on that exact published client version. `npm run pack:check`
builds real tarballs, rejects local dependency specifiers, and verifies a clean
consumer can install and import them through both ESM and CommonJS.

After the release changes pass review and CI, push the matching `v0.1.0` tag or run
**Publish SDKs** manually from `main`. The workflow validates the tag, runs the
checks, publishes client → server → React, and verifies an unauthenticated registry
installation.

For the first publication, provide a scoped npm publishing credential as the
repository secret `NPM_TOKEN`, or publish from an authenticated maintainer session.
No npm credential is committed. Subsequent releases can use
[npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) configured for
`norilu-ai/norilu-ts` and `publish.yml`; the workflow requests the required OIDC
permission. Node 24 supplies the supported npm version. Repository metadata is
included in each package for provenance.
