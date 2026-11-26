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
