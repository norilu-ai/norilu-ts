# Norilu TypeScript chat client

This private preview connects a custom UI to its own application's authenticated, same-origin chat adapter. The browser gets projected text and status. Your backend holds the server API key and authorizes the conversation on each request.

```ts
import { createConversation } from "@norilu/client";

const chat = createConversation("conversation-id");
chat.subscribe(render);
await chat.refresh();
await chat.send("What needs my attention?");
```

The render callback receives the current snapshot, including `pendingText`, `canSend` and `canRefresh`. After an unconfirmed send, use `refresh()` to read the saved conversation. Call `chat.dispose()` on account or conversation changes to abort requests and release subscriptions. For a sample Go adapter and the generated browser contract, see the preview artifacts in Norilu's SDK build.

The SDK contains no UI or theme. Render the state in your own design system. The current Norilu server API creates owner-context sessions. Use this preview for authorized testing with separately scoped agents and connections.

This repository receives generated snapshots from `product/sdks` in Norilu. The snapshot's `source.json` identifies the tested source and contract.
