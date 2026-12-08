# `@norilu/react`

React provider, headless hooks, and host-adaptable `<AgentThread />` component built on `@norilu/client`. Uses CSS `@layer norilu` with `.nrl-*` scoped classes and `--norilu-*` CSS custom properties (no Shadow DOM) so it composes cleanly with Tailwind, shadcn/ui, portals, and Next.js SSR.

## Quickstart

1. Mint a short-lived browser token on your server with `@norilu/server`:

```ts
// app/api/norilu-token/route.ts
import { Norilu } from "@norilu/server";

const norilu = new Norilu({ apiKey: process.env.NORILU_SECRET_KEY });

export async function POST() {
  const token = await norilu.tokens.create({
    space: org.id,
    user: currentUser.id,
    agent: "def_cra_assistant",
    permissions: ["run", "approve", "feedback"],
    allowedOrigins: [process.env.NEXT_PUBLIC_APP_ORIGIN!],
  });
  return Response.json(token);
}
```

2. Render `<NoriluProvider>` and `<AgentThread />` in your React app:

```tsx
import "@norilu/react/styles.css";
import { NoriluProvider, AgentThread } from "@norilu/react";

export function AssistantPanel({ orgId, userId }: { orgId: string; userId: string }) {
  return (
    <NoriluProvider
      scopeKey={`${orgId}:${userId}`}
      // Pass inline theme tokens OR theme="space" to load workspace/agent branding from GET /api/embed/v1/theme
      theme="space"
      getToken={async () => {
        const res = await fetch("/api/norilu-token", { method: "POST" });
        return res.json();
      }}
    >
      <AgentThread
        agentId="def_cra_assistant"
        allowFeedback
        placeholder="Ask about this month's CRAs..."
      />
    </NoriluProvider>
  );
}
```

Or use `useAgentThread()` directly to build a fully custom UI on top of the same streaming & approval state machine.

### Scoped approvals and reviewer handoff

End customers authenticate only in your app; CFOs and other reviewers need no Norilu account.
Your backend maps its roles to `permissions: ["run", "approve"]`, `approvalTiers: ["low", "high"]`,
optional `approvalTools`, and `actor: { id, role, email }` in `norilu.tokens.create()`.
Omitting tiers retains all-tier authority; `["*"]` explicitly allows all tiers,
while `[]` allows none. Agent approval rules default to `tier: "low"`.

```tsx
<NoriluProvider getToken={getToken} scopeKey={`${spaceId}:${userId}`} theme="space">
  <ApprovalQueue tier="high" />
</NoriluProvider>
```

Import `ApprovalQueue` from `@norilu/react` and the existing stylesheet. It uses
`--norilu-*` theme tokens, shows loading/errors/empty state, and supports decision
notes. Refresh occurs on mount, after decisions and from the Refresh button.
For your own UI, `usePendingApprovals({ tier? })` returns `approvals`, `loading`,
`resolving`, `error`, `refresh()` and `resolve(approval, decisions, { note? })`.
Change the provider `scopeKey` on user/space switches to discard prior state.
`ApprovalCard` shows “Requires approval from an authorized reviewer” without action
buttons when the reviewer lacks authority. `AgentThread` also supports its existing
custom `ApprovalCard` slot for host escalation UI.

## Composable primitives

Import the stylesheet once. All React exports render in Light DOM inside your
provider and use its `--norilu-*` tokens in `@layer norilu`.

- `ToolStep({ step })` displays running, completed, failed, interrupted and
  requires-action tool calls. Pass a `ToolCallStep` from `useAgentThread().state`.
- `ArtifactCard({ artifact, onDownload })` passes only the artifact ID to your
  scoped download callback, with busy and retryable error states. The default
  `AgentThread` uses its thread's authenticated artifact download; no public URL
  or token is put on an anchor.
- `InterruptButton({ cancel, disabled? })` accepts `useAgentThread().cancel`, waits
  for cancellation and displays failures.
- `useThreads()` subscribes to the client's thread store and returns `threads`,
  `nextCursor`, `loading`, `error`, `refresh()`, `loadMore()`, `create({ agentId })`,
  `get(id)` and `delete(id)`. Mutations reject on failure and expose `error`.
  Change the provider's `scopeKey` when switching users or customer spaces.

```tsx
function Conversations() {
  const [threadId, setThreadId] = useState<string | null>(null);
  return (
    <>
      <ThreadList
        agentId="def_assistant"
        selectedThreadId={threadId}
        onSelect={(thread) => setThreadId(thread?.id ?? null)}
      />
      <AgentThread key={threadId} agentId="def_assistant" threadId={threadId} />
    </>
  );
}
```

`ThreadList` calls the list/create/get/delete APIs, supports pagination, and reports
failures without switching or removing the active conversation. The current API
supplies IDs and timestamps rather than conversation titles.

For a floating copilot, replace `AgentThread` with:

```tsx
<NoriluProvider getToken={getToken} scopeKey={`${spaceId}:${userId}`} theme="space">
  <AgentDrawer agentId="def_assistant" title="Assistant" approvals />
</NoriluProvider>
```

`approvals` is optional and requires an approval-capable token. Its badge and inbox
share one `usePendingApprovals()` result, refreshed after decisions, on window
focus and every 15 seconds. The drawer opens with focus on Close, supports Escape,
restores launcher focus and retains the conversation when closed. It is a
nonmodal dialog, so customers can keep interacting with your product.

### Customer-created agents

Use `AgentWorkspace` for a multi-agent sidebar, conversation, and optional builder:

```tsx
import { AgentWorkspace, NoriluProvider } from "@norilu/react";
import "@norilu/react/styles.css";

<NoriluProvider getToken={getToken} scopeKey={`${spaceId}:${userId}`} theme="space">
  <AgentWorkspace
    allowCreate
    approvals
    allowFeedback
    defaultAgentId="def_assistant"
    availableTools={[{ name: "records.read", label: "Read records" }]}
  />
</NoriluProvider>;
```

The sidebar lists the token's accessible workspace and space agents. `allowCreate`
shows New agent and Edit/Delete actions for space agents; operator-managed
workspace agents remain read-only. Creating an agent immediately adds it to the
sidebar, selects it, and opens its conversation. Deleting the selected agent
selects an available agent or shows an empty state. `defaultAgentId` chooses the
initial agent if accessible; otherwise the first available agent is selected.
`approvals` enables a shared inbox and count, refreshed after decisions, on focus,
and every 15 seconds. Omit it for tokens without approval permission.

Mint a token with `build` permission on your backend to allow agent creation,
updates and deletion. An agent ID may be omitted for build-capable tokens:

```ts
const token = await norilu.tokens.create({
  space: org.id,
  user: currentUser.id,
  permissions: ["build", "run", "approve", "feedback"],
  buildPolicy: { maxAgents: 10, allowedTools: ["records.read"] },
  allowedOrigins: [process.env.NEXT_PUBLIC_APP_ORIGIN!],
});
```

`availableTools` controls the picker; the server enforces the token's actual build
policy, tool permissions and quota. Each selected tool can require approval.
Neither the picker nor `allowCreate` grants permissions.

For a standalone form, use `AgentBuilder` inside the provider:

```tsx
<AgentBuilder
  agent={selectedAgent} // optional EmbedAgent; omit to create
  availableTools={[{ name: "records.read", label: "Read records" }]}
  onSaved={(agent) => setSelectedAgent(agent)}
  onCancel={() => closeEditor()}
/>
```

The prompt bar is enabled by default for creating and editing space agents. Describe
what the agent should do and click **Draft agent** to fill the form, including tool
and approval choices. Review or tweak the result, then click **Create agent** (or
**Save changes**). Drafting never saves an agent. Set `conversational={false}` to
hide the prompt bar. Draft errors appear inline and retain your existing fields.

Name and Instructions are required. Name allows 64 characters and Description
allows 200. Saving disables the form and reports API failures inline while keeping
the draft. Existing tools and approval rules are retained when the picker is
omitted. Workspace agents cannot be edited by this form. `onSaved` receives the
saved definition after a successful create or update. All components accept
`className` and inherit the provider's theme in Light DOM.

For custom UIs, `useSpaceAgents()` returns `{ agents, loading, saving, error,
refresh, draft, create, update, remove }`. It uses `client.agents` from the provider and
shares its agent list with other hook consumers in that provider. `create(input)`
and `update(id, input)` return the saved `EmbedAgent`; `remove(id)` deletes it.
`draft({ goal, current? })` returns a `CreateAgentInput` for review without changing the list.
`refresh()` reloads the list. Mutations update the list only after API success,
reject on failure, and retain `NoriluClientError` status/code in `error`, including
403 permission failures, 409 `agent_limit_reached`, and 400 validation/secret
errors. A failed refresh retains the last successful list. Change `scopeKey` on
customer/user switches to reset the list, workspace selection, drafts and thread;
outstanding responses cannot populate the new customer's UI.

### Customer connections

```tsx
<ConnectButton
  provider="Gmail"
  connected={gmailConnected}
  pending={connectionPending}
  getConnectUrl={async () => {
    const response = await fetch("/api/customer-connect", { method: "POST" });
    if (!response.ok) throw new Error("Could not create a connection link.");
    return response.json(); // { url }, minted by norilu.connectLinks.create() on your server
  }}
/>
```

Alternatively pass `url="https://app.norilu.com/connect/..."`. The button opens a
popup with no opener, accepts only absolute HTTPS links without URL credentials,
and reports blocked popups and backend failures. Your backend authenticates the
customer, selects their space and mints the connect link using `@norilu/server`;
never expose that server API key. Your app supplies the connected/pending state
from its own connection status. Use `useAgentThread().state.connectorRequired` to
show this button alongside the provider and reason requested by a run.

## Hosted script for sites without React

The dashboard build produces `/embed.js`, containing React, ReactDOM, the client,
components and CSS. Host pages install no packages or global React. The public
script response supports CORS; API calls still enforce the browser token's
`allowedOrigins`, permissions and customer-space scope.

```html
<script src="https://app.norilu.com/embed.js" crossorigin="anonymous"></script>
<script>
  const assistant = Norilu.mount({
    // Omit target to append to document.body. Pass a selector or an element otherwise.
    target: "#assistant",
    agentId: "def_assistant",
    mode: "drawer", // or "inline"; use "workspace" for the multi-agent UI
    getToken: async () => {
      const response = await fetch("/api/norilu-token", { method: "POST" });
      if (!response.ok) throw new Error("Sign in to open the assistant.");
      return response.json();
    },
    theme: { colors: { accent: "#2563eb" } },
    approvals: true, // optional drawer inbox and badge
  });
  // Before logout, tenant switches or removing the host view:
  // assistant.unmount(); then mount again with the new user's getToken callback.
</script>
```

Create `#assistant` before this example runs, or omit `target`. `baseUrl` optionally
selects a different Norilu API deployment. `Norilu.version` identifies the bundled
SDK release; `/embed.js` has a short cache lifetime and asset ETags for updates.

To mount the multi-agent workspace without React, omit `agentId` and use:

```js
const workspace = Norilu.mount({
  target: "#assistant",
  mode: "workspace",
  getToken,
  allowCreate: true,
  availableTools: [{ name: "records.read", label: "Read records" }],
  approvals: true,
});
// workspace.unmount();
```

`allowCreate` and `availableTools` apply to workspace mode. An optional `agentId`
selects its initial agent. Inline and drawer modes continue to require `agentId`.
Unmount and mount with a fresh token callback when switching customers.

Each instance owns a Shadow Root. It fetches `GET /api/embed/v1/theme`, merges local
`theme` overrides, follows the system color scheme for `mode: "auto"`, and applies
validated variables to `:host`. Font stylesheets are validated against the shared
Google Fonts HTTPS allowlist and loaded only into `document.head`. A failed Space
Theme fetch retains defaults plus local overrides. React consumers can get the same
merge with `theme="space" spaceThemeOverrides={...}`.

Custom elements also accept configuration through JavaScript properties:

```js
const inbox = document.createElement("norilu-approvals");
inbox.options = { getToken, agentId: "def_assistant", mode: "inline" };
document.body.append(inbox);
// inbox.dispose(); or inbox.remove();
```

`<norilu-agent>` accepts the same options (including workspace, drawer and inline modes). No token
attributes are supported. `unmount()`, `dispose()` or disconnection unmounts React,
aborts the client, clears cached tokens and empties the Shadow Root. Reinserted
elements require fresh `.options`. Tokens stay in memory; requests omit cookies
and reject redirects. Your backend must mint short-lived browser tokens for the
actual signed-in user and allowed host origin. Norilu supplies the embedded agent
and reviewer UI; your application supplies customer login, authorization and billing.

Build and verify locally with `npm run check` in this package. The dashboard's
normal `npm run build` also builds the script from these sources; no committed
bundle, SDK checkout installation or cloud deployment is required.
