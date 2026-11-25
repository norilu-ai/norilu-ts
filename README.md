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

This preview targets the browser API in #564/#568. The HTTP/SSE suite exercises a local real HTTP fixture. End-to-end staging verification against the deployed token/browser API remains a release gate until that API is available; passing fixtures do not establish backend authorization or deployment readiness.

```sh
npm ci
npm run check
npm pack --dry-run
```
