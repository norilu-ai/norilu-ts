# Norilu TypeScript SDK

This private preview connects your UI to an authenticated chat adapter on your
application's origin. Your backend holds the Norilu API key, authorizes each
conversation request, and selects the data the signed-in user can see.

| Package | Responsibility |
| --- | --- |
| `@norilu/protocol` | OpenAPI contract, event types and decoders for the application adapter |
| `@norilu/core` | Conversation state, transport interface, and reply recovery |
| `@norilu/client` | Same-origin HTTP and SSE transport, with `createConversation` for the default setup |
| `@norilu/react` | `useChat` and `useChatInput` for React 18 and 19 |

## Connect a conversation

```ts
import { createConversation } from "@norilu/client";

const chat = createConversation("conversation-id");
chat.subscribe(render);
await chat.refresh();
await chat.send("What needs my attention?");
```

The snapshot includes `messages`, `phase`, `error`, `canSend` and `canRefresh`.
After an unconfirmed send, use `refresh()` to read the saved conversation.
Create one store per signed-in user and conversation. Call `chat.dispose()`
when either changes to clear the store and release its requests and subscriptions.

Applications with another transport can implement `ChatTransport` and pass it
to `createConversationStore(id, transport)` from `@norilu/core`.

## Use it with React

Pass the same store to each component that reads the conversation. Load its
initial snapshot with `chat.refresh()` in your authenticated application.
Use `useChat` on its own if you manage the composer state.

```tsx
import type { ConversationStore } from "@norilu/core";
import { useChat, useChatInput } from "@norilu/react";

export function AgentChat({ chat }: { chat: ConversationStore }) {
  const state = useChat(chat);
  const { input, handleInputChange, handleSubmit } = useChatInput(state);

  return (
    <>
      {state.messages.map((message) => (
        <article key={message.id}>
          <p>{message.text}</p>
          {message.toolCalls?.map(({ toolCallId, toolName, args, status }) => (
            <div key={toolCallId}>
              {toolName === "getWeather" && typeof args?.city === "string"
                ? `Weather for ${args.city}`
                : toolName}{" "}
              · {status}
            </div>
          ))}
        </article>
      ))}
      {state.error && <p role="alert">{state.error.message}</p>}
      {state.phase === "unconfirmed" && (
        <button type="button" onClick={() => void state.refresh().catch(() => {})}>
          Check saved reply
        </button>
      )}
      <form onSubmit={handleSubmit}>
        <input
          aria-label="Message"
          value={input}
          maxLength={8000}
          onChange={handleInputChange}
        />
        <button disabled={!state.canSend || !input.trim()}>Send</button>
      </form>
    </>
  );
}
```

### Project tool activity

The adapter may emit a `tool` event with `toolCallId`, `toolName` and
`status`. Use the same ID throughout the invocation. `args` and `result`
are optional application-approved data. Select the tool names and individual
fields you expose at the backend. Keep raw activity details and credentials
server-side.

```text
data: {"type":"tool","toolCall":{"toolCallId":"weather-1","toolName":"getWeather","status":"running","args":{"city":"Paris"}}}

data: {"type":"tool","toolCall":{"toolCallId":"weather-1","toolName":"getWeather","status":"completed","result":{"celsius":17}}}

```

Each event updates the existing call in the assistant message. Include
`input` and the final `toolCalls` in saved turns to restore the full display
on reload. Existing adapters that project text and status work with the same
hooks. The full contract lives in [OpenAPI](packages/protocol/openapi.json).

The current hosted API creates owner-context sessions. Use this preview for
authorized testing with separately scoped agents and connections.

## Build a private preview

Use Node 24 to build and pack the SDK.

```sh
npm ci
npm run build
npm test
npm pack --workspaces
```

Install the matching `norilu-protocol-*.tgz`, `norilu-core-*.tgz` and
`norilu-client-*.tgz` archives together in a test application. Add
`norilu-react-*.tgz` for React. Run `npm run generate` after updating the
adapter contract.

## Run the example

The [Go demo instructions](https://github.com/Etolith/norilu-go/blob/4a10c44e1dfceda1df6b7631fdd07a6a6fe5e42a/example/README.md)
show how to combine the demo server with the browser example from this
repository. Build the frontend after compiling the SDK.

```sh
npm run build:example -- /tmp/norilu-example-web
```

To verify the two fixture projects, build the Go demo as an executable and
run `npm run test:example -- /absolute/path/to/demo`. The check exercises
streaming, saved replies and cross-project rejection in both directions.
