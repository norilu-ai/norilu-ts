# Norilu TypeScript SDK

This private preview connects your UI to your application's authenticated chat
adapter. Your backend holds the Norilu API key, authorizes each
conversation request, and selects the data the signed-in user can see.

| Package | Responsibility |
| --- | --- |
| `@norilu/protocol` | OpenAPI contract, event types and decoders for the application adapter |
| `@norilu/core` | Conversation state, transport interface, and reply recovery |
| `@norilu/client` | HTTP and SSE transport, with `createConversation` for the default setup |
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

Use `createConversation(id, { followActive: true })` to follow a saved reply
after a reload. Once `refresh()` finds an in-progress turn, the store reads
the saved conversation every three seconds while it stays in progress. A
temporary read failure gets one retry at the next interval. A confirmed
rejection or a second failed read surfaces an error so the user can check
the saved reply manually. Following stops when the turn leaves progress or
the store is disposed. Recovery only reads saved state. For a 429 response,
`ChatHTTPError` exposes the adapter's `code` and `retryAfter` in seconds when
supplied.

### Configure the adapter URL

The client defaults to `/api/norilu/conversations` on the page's origin.
`baseURL` sets a trusted origin and optional path prefix. For example,
`createConversation(id, { baseURL: "/preview" })` uses
`/preview/api/norilu/conversations`. An absolute URL such as
`https://chat.example.com/preview` works with a CORS-enabled adapter. If the
adapter uses cross-origin cookies, explicitly set `credentials: "include"`
and configure credentialed CORS for the application's origin. Expose the
`Retry-After` header on the adapter to make it available cross-origin.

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
          {message.steps?.map((step) => (
            <section key={step.id}>
              {step.text && <p>{step.text}</p>}
              {step.toolCalls.map(({ toolCallId, toolName, args, status }) => (
                <div key={toolCallId}>
                  {toolName === "getWeather" && typeof args?.city === "string"
                    ? `Weather for ${args.city}`
                    : toolName}{" "}
                  · {status}
                </div>
              ))}
            </section>
          ))}
          {message.text && <p>{message.text}</p>}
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

### Stream work steps

Each assistant message exposes ordered `steps`. A step can have user-facing
progress text, tool calls, or both. The final reply is in `message.text`.
Use `message.toolCalls` for a flat view of the same calls.

The adapter can send `step` events with public progress text and `tool`
events with the matching `stepId`. A tool can arrive before its step text.
Use the same call ID throughout an invocation. `args` and `result` are
optional application-approved data. Select the text, tool names and fields
at the backend and keep raw activity details and credentials server-side.

```text
data: {"type":"step","stepId":"weather","text":"Checking the forecast for Paris."}

data: {"type":"tool","stepId":"weather","toolCall":{"toolCallId":"weather-1","toolName":"getWeather","status":"running","args":{"city":"Paris"}}}

data: {"type":"tool","stepId":"weather","toolCall":{"toolCallId":"weather-1","toolName":"getWeather","status":"completed","result":{"celsius":17}}}

```

Include the final `steps` in both the result event and saved turn, and include
`input` to restore the user message. The hooks group tool-only data from older
adapters in one step. The wire format is in [OpenAPI](packages/protocol/openapi.json).

The current hosted API creates owner-context sessions. Use this preview for
authorized testing with separately scoped agents and connections.

## Install a private preview

The four packages share one version. Pin a specific GitHub prerelease and
install its four matching npm archives together. Run the following from your
application after the prerelease is available. GitHub access to this repository
is required.

```sh
preview_dir="$(mktemp -d)" &&
  gh release download v0.1.0-preview.3 --repo Etolith/norilu-ts \
    --pattern '*.tgz' --pattern SHA256SUMS --dir "$preview_dir" &&
  (cd "$preview_dir" && shasum -a 256 -c SHA256SUMS) &&
  npm install "$preview_dir"/*.tgz
```

## Prepare a release

Use `npm run version:set -- <version>` to update the root version, the package
versions, their internal dependencies and the lockfile in one change. CI
checks all of them. The SDK package version is separate from the OpenAPI
contract and from the agent version the app calls.

Use Node 24 to build and pack the SDK.

```sh
npm ci
npm run build
npm test
npm pack --workspaces
```

After merging and checking the release commit on `main`, push a matching `v`
tag such as `v0.1.0-preview.3`. The tag workflow verifies the version and tests,
then attaches the archives and `SHA256SUMS` to the private GitHub release.
Preview tags create prereleases. Use a new version for each changed build.

With Actions unavailable, build and test the tagged commit locally. Pack into
a clean directory, create `SHA256SUMS` with `shasum -a 256 ./*.tgz` from that
directory and attach the files with `gh release create <tag> --verify-tag
--prerelease --latest=false --generate-notes ./*.tgz SHA256SUMS`. If a failed
upload leaves a draft, verify that all four archives and the checksum file are
present before publishing it.

Install the matching `norilu-protocol-*.tgz`, `norilu-core-*.tgz` and
`norilu-client-*.tgz` archives together in a test application. Add
`norilu-react-*.tgz` for React. Run `npm run generate` after updating the
adapter contract.

## Run the example

The [Go SDK preview](https://github.com/Etolith/norilu-go/pull/1) includes the
two-project demo server. It streams recorded progress and allowlisted tool
activity, then restores the same steps and cards from saved turns. Build the
React frontend after compiling the SDK.

```sh
npm run build:example -- /tmp/norilu-example-web
```

To verify the two fixture projects, build the Go demo as an executable and
run `npm run test:example -- /absolute/path/to/demo`. The check exercises
live step and tool updates, restoration in a fresh store and cross-project
rejection in both directions.
