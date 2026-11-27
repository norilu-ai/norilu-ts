# @norilu/client

A headless, DOM-free client for Norilu's direct `/api/embed/v1` browser API. The source of truth lives in `Etolith/norilu/product/sdks/client`; this package replaces the old same-origin chat adapter preview.

```ts
import { createNoriluClient } from "@norilu/client";

const client = createNoriluClient({
  getToken: async () => {
    const response = await fetch("/api/norilu-token", { method: "POST" });
    if (!response.ok) throw new Error("Sign in again");
    return response.json(); // { token: "nrl_bt_...", expires_at: "..." }
  },
});
const thread = client.thread({ agentId: "def_your_agent" });
const text = thread.store.select((state) => state.activeStream?.text ?? "");
const unsubscribe = text.subscribe(() => renderText(text.getSnapshot()));
await thread.send("Review this invoice");
// Present pendingApproval.calls before asking the user to approve or deny.
// await thread.approveAll(); await thread.denyAll();
unsubscribe();
client.dispose(); // logout, account or organization switch
```

Your backend authenticates its user and mints a scoped short-lived `nrl_bt_` token. The browser never chooses its own customer space, user, agent or permissions. `agentId` checks the returned token-scoped thread; it does not grant authority. Server credentials are rejected before any request. Tokens remain in memory. Return expiry metadata for proactive refresh; a plain token string refreshes once on `401 token_expired`. Revocation fails closed and requires a new authenticated client.

Pass `baseUrl` for another Norilu deployment and `transport` for an injected Fetch implementation. The core uses standard Fetch, streams, AbortController, Blob and TextDecoder APIs, with no browser UI or storage globals. Typechecking uses ES2022 and Node Fetch types without the DOM library. It ships ESM, CommonJS and declarations.

`getSnapshot`, `subscribe` and `select(selector, isEqual?)` support `useSyncExternalStore`. Select `messages` independently from `activeStream` so text deltas leave history unchanged. Active state includes text, JSON fragments grouped by response index, provisional UI, canonical redacted activity and derived tool-call steps. Final messages retain structured output, finalized UI and artifact metadata when supplied by the API. Tool argument/output summaries remain absent until the server provides a safe public summary. Raw activity detail is never repurposed as a summary.

`send(input, { fileIds, idempotencyKey })` creates a thread as needed. `uploadFile(blob, name)` sends binary data and returns the existing Output metadata; pass its `id` in `fileIds`. `approve(decisions)` requires every current pending call exactly once. Tokens without approval permission see call identities with `arguments: null` and cannot approve. The server checks exact payloads and current authority again.

Writes are never automatically replayed after a network error or interrupted stream. State becomes `unconfirmed`; call `refresh()` to recover the saved snapshot before submitting another action. HTTP authentication expiry is retried once because the rejected request was not accepted, using the same body and idempotency key. There is no invented SSE replay cursor. Refresh reports active or durably waiting runs as `waiting`; use `cancel()` or refresh again. `cancel()` requests server cancellation and preserves saved history. `downloadArtifact(id)` returns an authenticated Blob. `reportIssue(turnId, { reason, expectedBehavior })` sends feedback. `client.threads` exposes list/create/get/delete plus a selectable list store; pagination uses `{ after }`.

Pure theme helpers are exported: `resolveNoriluTheme(local, space, colorScheme)`, `computeAccentForeground(accent)`, `contrastRatio(a, b)` and `themeToCssVars(resolved)`. JSON tokens contain hex colors and numeric dimensions. Merge order is defaults, space, local (including selected scheme layers). Unreadable accent foregrounds are corrected to WCAG AA contrast. Font URLs allow only the HTTPS Google Fonts stylesheet endpoints; this package does not load fonts or apply styles. Schema, dashboard persistence, remote delivery, React styling and widget integration remain separate responsibilities under #579.

This preview targets the browser API in #564/#568. The standalone HTTP/SSE suite validates the generated browser contract. The source repository also exercises this client through real Node HTTP requests into the candidate gateway, account database and scripted engine, including native requests without an Origin, file uploads, exact approval/denial, visitor projection and revocation. These tests use synthetic accounts and no provider keys. Authenticated deployed-runtime verification remains a release gate: the current shared review environment has billing/customer-space runtime delivery disabled. Local integration results do not establish deployed readiness.

```sh
npm ci
npm run check
npm pack --dry-run
```

Wire types are generated from the canonical `browser-v1.openapi.json` with pinned `openapi-typescript`. Source CI regenerates that document with the backend producer and rejects drift. Run `npm run generate:contract` after updating that document; `npm run check:contract` detects generated-type drift.

After a lost write response, `pendingOperation` exposes the original request key and kind. `refresh()` checks that operation's receipt and the saved turn before allowing a fresh action. Unknown or missing receipts, and an explicit `write_outcome_unknown` failure, remain unconfirmed. Inspect the recorded outcome instead of resubmitting the intent.

The core requires Fetch with readable response streams, AbortController/AbortSignal.any, TextEncoder/TextDecoder, Blob, and a secure `crypto.randomUUID` for automatically generated idempotency keys. A native app can supply its Fetch adapter through `transport`; its backend must mint an explicit mobile token for requests without an Origin. No React Native or Expo runtime has been verified in this change. In an Expo app, install [Expo Crypto](https://docs.expo.dev/versions/latest/sdk/crypto/) with `npx expo install expo-crypto` and install its secure UUID implementation before creating the client when the runtime lacks one:

```ts
import { randomUUID } from "expo-crypto";

if (!globalThis.crypto?.randomUUID) {
  const crypto = globalThis.crypto ?? {};
  Object.defineProperty(crypto, "randomUUID", { value: randomUUID });
  if (!globalThis.crypto) Object.defineProperty(globalThis, "crypto", { value: crypto });
}
```

### Scoped approvals and reviewer handoff

End customers authenticate only in your app; CFOs and other reviewers need no Norilu account.
Your backend maps its roles to `permissions: ["run", "approve"]`, `approvalTiers: ["low", "high"]`,
optional `approvalTools`, and `actor: { id, role, email }` in `norilu.tokens.create()`.
Omitting tiers retains all-tier authority; `["*"]` explicitly allows all tiers,
while `[]` allows none. Agent approval rules default to `tier: "low"`.

```ts
const { data } = await client.approvals.list();
const approval = data[0];
const result = await client.approvals.resolve(
  approval.thread_id,
  approval.turn_id,
  approval.approvals.map((call) => ({ call_id: call.call_id, approve: true })),
  { note: "Reviewed by finance", idempotencyKey: crypto.randomUUID() },
);
console.log(result.resolved_by);
```

Pending calls expose `tier` and `can_approve`. The queue includes only complete
action batches authorized by the token, within its customer space and agent,
across requesters. Other users’ thread histories remain private.
Keep the same decision key and note on a retry; refresh after an uncertain response.
Browser decision actor metadata comes from the verified token, never request input.
