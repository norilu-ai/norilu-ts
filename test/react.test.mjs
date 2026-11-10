import assert from "node:assert/strict";
import { test } from "node:test";
import { createConversationStore } from "@norilu/core";
import { useChat, useChatInput } from "@norilu/react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

test("React renders saved steps and tool calls from a framework-neutral conversation store", async () => {
  const tool = {
    toolCallId: "weather-1",
    toolName: "getWeather",
    status: "completed",
    args: { city: "Paris" },
  };
  const chat = createConversationStore("sample", {
    async read(id) {
      return {
        id,
        status: "idle",
        turns: [{
          id: "turn-1",
          status: "completed",
          output: "It's sunny.",
          steps: [{ id: "step-1", text: "Checking local weather.", toolCalls: [tool] }],
        }],
      };
    },
    async send() {
      throw new Error("Unexpected send");
    },
  });
  await chat.refresh();
  assert.deepEqual(chat.getSnapshot().messages.at(-1).toolCalls, [tool]);

  function Chat() {
    const state = useChat(chat);
    const form = useChatInput(state);
    return createElement("form", { onSubmit: form.handleSubmit },
      createElement("input", { value: form.input, onChange: form.handleInputChange }),
      state.messages.flatMap((message) => message.steps?.map((step) =>
        createElement("section", { key: step.id }, step.text, step.toolCalls.map((call) =>
          createElement("span", { key: call.toolCallId }, call.toolName + " " + call.args.city),
        )),
      ) ?? []),
    );
  }

  assert.match(renderToStaticMarkup(createElement(Chat)), /Checking local weather\.<span>getWeather Paris/);
  chat.dispose();
});
