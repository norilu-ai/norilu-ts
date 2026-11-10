import assert from "node:assert/strict";
import { test } from "node:test";
import { createConversationStore } from "@norilu/core";
import { useChat, useChatInput } from "@norilu/react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

test("React renders tool calls from a framework-neutral conversation store", async () => {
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
        turns: [{ id: "turn-1", status: "completed", output: "It's sunny.", toolCalls: [tool] }],
      };
    },
    async send() {
      throw new Error("Unexpected send");
    },
  });
  await chat.refresh();

  function Chat() {
    const state = useChat(chat);
    const form = useChatInput(state);
    return createElement("form", { onSubmit: form.handleSubmit },
      createElement("input", { value: form.input, onChange: form.handleInputChange }),
      state.messages.flatMap((message) => message.toolCalls?.map((call) =>
        createElement("span", { key: call.toolCallId }, call.toolName + " " + call.args.city),
      ) ?? []),
    );
  }

  assert.match(renderToStaticMarkup(createElement(Chat)), /getWeather Paris/);
  chat.dispose();
});
