# Norilu TypeScript SDKs

Monorepo publishing the official Norilu TypeScript packages:

| Package | Path | Purpose |
|---|---|---|
| `@norilu/client` | [`packages/client`](./packages/client) | DOM-free browser thread client, SSE streaming, approvals, and `NoriluTheme` resolver |
| `@norilu/server` | [`packages/server`](./packages/server) | Server SDK (`nrl_sk_...`) for runs, threads, approvals, and short-lived `nrl_bt_...` browser tokens |
| `@norilu/react` | [`packages/react`](./packages/react) | `<NoriluProvider>` (`theme` or `theme="space"`), `useAgentThread`, and host-adaptable `<AgentThread />` |

## Development

```bash
npm ci
npm run check
npm run pack:check
```

## Publishing

```bash
npm run build
npm publish --workspace @norilu/client --access public
npm publish --workspace @norilu/server --access public
npm publish --workspace @norilu/react --access public
```
