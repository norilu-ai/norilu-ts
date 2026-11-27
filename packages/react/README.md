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
