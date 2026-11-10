# Norilu TypeScript chat client

This private preview connects a custom UI to its own application's authenticated, same-origin chat adapter. The browser gets projected text and status. Your backend holds the server API key and authorizes the conversation on each request.

```ts
import { createConversation } from "@norilu/client";

const chat = createConversation("conversation-id");
chat.subscribe(render);
await chat.refresh();
await chat.send("What needs my attention?");
```

The render callback receives the current snapshot, including `pendingText`, `canSend` and `canRefresh`. After an unconfirmed send, use `refresh()` to read the saved conversation. Call `chat.dispose()` on account or conversation changes to abort requests and release subscriptions.

The SDK contains no UI or theme. Render the state in your own design system. The current Norilu server API creates owner-context sessions. Use this preview for authorized testing with separately scoped agents and connections.

## Build a private preview

Use Node 24 to build and pack the browser client for an authorized test
application.

```sh
npm ci
npm run build
npm test
npm pack
```

Install the resulting `norilu-client-*.tgz` in your application. This repository
owns the browser client and the application adapter contract in `openapi.json`.
Run `npm run generate` after updating the contract.

## Run the example

The [Go demo instructions](https://github.com/Etolith/norilu-go/tree/main/example)
show how to combine the demo server with the frontend from this repository.
Build the frontend after compiling the SDK.

```sh
npm run build:example -- /tmp/norilu-example-web
```

To verify the two fixture projects, build the Go demo as an executable and
run `npm run test:example -- /absolute/path/to/demo`. The check exercises
streaming, saved replies and cross-project rejection in both directions.
