# `@norilu/server`

TypeScript server SDK for running Norilu agents inside isolated customer spaces, streaming turns, approving pending actions, and minting short-lived browser tokens (`nrl_bt_...`) for `@norilu/client` and `@norilu/react`.

## Quickstart

```ts
import { Norilu } from "@norilu/server";

const norilu = new Norilu({
  apiKey: process.env.NORILU_SECRET_KEY,
});

// 1. Start an agent run in an isolated customer space
const run = await norilu.runs.start("def_billing_support", {
  space: org.id,
  user: currentUser.id,
  input: "Check end-of-month CRA timesheets and draft client follow-ups.",
});

// 2. Or stream events over SSE
const stream = await norilu.runs.stream("def_billing_support", {
  space: org.id,
  user: currentUser.id,
  input: "Summarize open discrepancies.",
});
for await (const event of stream) {
  if (event.type === "output_text.delta") process.stdout.write(event.delta);
}

// 3. Approve a pending protected tool call
if (run.status === "requires_action") {
  await norilu.runs.resume(run.thread_id, {
    space: org.id,
    user: currentUser.id,
    approved: true,
  });
}

// 4. Mint a short-lived browser token for @norilu/client / @norilu/react
const token = await norilu.tokens.create({
  space: org.id,
  user: currentUser.id,
  agent: "def_billing_support",
  permissions: ["run", "approve"],
  allowedOrigins: ["https://app.example.com"],
  ttlSeconds: 300,
});

// 5. Issue or revoke a single-use customer connector link (requires `spaces:write`)
const link = await norilu.connectLinks.create(customerSpace.id, {
  provider: "gmail",
  level: "read-draft",
  returnUrl: "https://app.example.com/settings/integrations",
});

await norilu.connectLinks.revoke(customerSpace.id, link.id);
```

### Scoped approvals and reviewer handoff

End customers authenticate only in your app; CFOs and other reviewers need no Norilu account.
Your backend maps its roles to `permissions: ["run", "approve"]`, `approvalTiers: ["low", "high"]`,
optional `approvalTools`, and `actor: { id, role, email }` in `norilu.tokens.create()`.
Omitting tiers retains all-tier authority; `["*"]` explicitly allows all tiers,
while `[]` allows none. Agent approval rules default to `tier: "low"`.

```ts
const pending = await norilu.approvals.list({ space: "org_acme", tier: "high" });
const approval = pending.data[0];
await norilu.runs.resume(approval.thread_id, {
  space: "org_acme",
  turnId: approval.turn_id,
  decisions: approval.approvals.map((call) => ({ callId: call.call_id, approve: true })),
  actor: { id: "cfo_1", role: "space_admin" },
  note: "Reviewed by finance",
});
```

`approvals.list({ space, tier?, user?, signal? })` requires `approvals:write`.
`runs.resume()` and `runs.streamResume()` accept `actor` and `note`, which are saved as
`resolved_by` on the decision input/result. Pass the requester’s `user` from the queue when resolving their thread.
