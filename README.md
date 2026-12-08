# Norilu TypeScript SDKs

Official TypeScript packages for embedding Norilu agents in your product. Release
`0.2.0` adds customer-created space agents, conversational drafting, and a multi-agent
workspace alongside streaming conversations and scoped approvals.

| Package          | Path                                   | Purpose                                                                                                   |
| ---------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `@norilu/client` | [`packages/client`](./packages/client) | DOM-free browser client for threads, SSE streaming, approvals, agent CRUD and drafting, and theme helpers |
| `@norilu/server` | [`packages/server`](./packages/server) | Server SDK for runs, threads, approvals, and short-lived browser tokens with build policies               |
| `@norilu/react`  | [`packages/react`](./packages/react)   | Themed provider, headless hooks, conversation components, `AgentBuilder`, and `AgentWorkspace`            |

## Customer-created agents

Your backend authenticates the customer, selects their space and user, and mints a
short-lived browser token. Grant `build` permission to allow space-agent creation,
updates, deletion, and conversational drafting. Build-capable tokens may omit an
agent ID:

```ts
import { Norilu } from "@norilu/server";

const norilu = new Norilu({ apiKey: process.env.NORILU_SECRET_KEY });
const token = await norilu.tokens.create({
  space: "org_acme",
  user: "user_123",
  permissions: ["build", "run"],
  buildPolicy: { maxAgents: 10, allowedTools: ["records.read"] },
  allowedOrigins: ["https://app.example.com"],
});
```

Keep server credentials on your backend. The server enforces the token's customer
space, permissions, tool allowlist, and agent quota.

`client.agents` exposes `list()`, `create(input)`, `update(id, input)`, and
`delete(id)`. Its conversational `draft({ goal, current? })` returns a proposed
agent definition for review without saving it. In React, `useSpaceAgents()` shares
the agent list within a provider and exposes `refresh`, `draft`, `create`, `update`,
and `remove`, plus loading, saving, and error state.

```tsx
import "@norilu/react/styles.css";
import { AgentWorkspace, NoriluProvider } from "@norilu/react";

<NoriluProvider getToken={getToken} scopeKey={`${spaceId}:${userId}`} theme="space">
  <AgentWorkspace allowCreate availableTools={[{ name: "records.read", label: "Read records" }]} />
</NoriluProvider>;
```

`AgentWorkspace` combines an agent sidebar, conversations, and an optional builder.
Customer-created space agents can be edited or deleted; operator-managed workspace
agents remain read-only. `AgentBuilder` also works as a standalone form, with a
prompt bar that drafts instructions, tools, and approval choices before the user
saves. `availableTools` controls the picker and `allowCreate` controls the UI; the
token determines authority. Change `scopeKey` on customer or user switches to reset
provider state.

## Hosted workspace without React

The hosted `/embed.js` script bundles React, the client, components, and styles.
Use workspace mode to show multiple agents and enable customer creation:

```html
<script src="https://app.norilu.com/embed.js" crossorigin="anonymous"></script>
<script>
  const workspace = Norilu.mount({
    mode: "workspace",
    getToken: async () => {
      const response = await fetch("/api/norilu-token", { method: "POST" });
      if (!response.ok) throw new Error("Sign in to open the workspace.");
      return response.json();
    },
    allowCreate: true,
    availableTools: [{ name: "records.read", label: "Read records" }],
  });
  // Call workspace.unmount() before logout or switching customers.
</script>
```

Workspace mode accepts an optional `agentId` for initial selection. Inline and
drawer modes require an `agentId`. Add `approvals: true` when the token includes
approval permission. Your application supplies customer login and authorization.
See the package READMEs for full APIs, approval workflows, and styling options.

## Development and release validation

```bash
npm ci
npm run check
npm run pack:check
```

`npm run check` runs formatting, contract generation checks, typechecks, and tests.

## Publishing

The release version is `0.2.0`. All three packages use the same release
version; React depends on that exact published client version. `npm run pack:check`
builds real tarballs, rejects local dependency specifiers, and verifies a clean
consumer can install and import them through both ESM and CommonJS.

After the release changes pass review and CI, push the matching `v0.2.0` tag or run
**Publish SDKs** manually from `main`. The workflow validates the tag, runs the
checks, publishes client → server → React, and verifies an unauthenticated registry
installation.

Releases publish via [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/)
(GitHub Actions OIDC) configured on npmjs.com for `norilu-ai/norilu-ts` and
`publish.yml`. No `NPM_TOKEN` secret is stored in the repository; the workflow
requests `id-token: write`, runs on Node 24 (npm 11.5.1+), and publishes all
three packages with provenance.
