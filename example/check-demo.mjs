import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { resolve } from "node:path";
import Ajv from "ajv/dist/2020.js";
import browserOpenAPI from "../packages/protocol/openapi.json" with { type: "json" };

async function checkDemo(executable, contract) {
  const child = spawn(executable, [], {
    env: {
      ...process.env,
      NORILU_DEMO_PORT: "0",
      NORILU_PROJECT_NORTH_KEY: "",
      NORILU_PROJECT_SOUTH_KEY: "",
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const closed = once(child, "close");
  const lines = createInterface({ input: child.stdout });
  const passwords = new Map();
  let base;
  const deadline = setTimeout(() => child.kill(), 20000);
  try {
    for await (const line of lines) {
      const [command, first, second] = line.split(" ");
      if (command === "Sign-in") passwords.set(first, second);
      if (command === "Ready") {
        base = new URL(first);
        break;
      }
    }
    assert.equal(base?.hostname, "127.0.0.1");
    assert.equal(passwords.size, 2);
    const { createConversation } = await import("@norilu/client");
    const ajv = new Ajv().addKeyword("components");
    const validate = (name) =>
      ajv.compile({ ...contract.components.schemas[name], components: contract.components });
    const validSnapshot = validate("Conversation");
    const validEvent = validate("ChatEvent");
    const nativeFetch = globalThis.fetch;
    function request(id, path, init = {}, origin = base.origin) {
      const headers = new Headers(init.headers);
      assert.equal(headers.has("authorization"), false, "browser SDK sends no server key");
      headers.set(
        "Authorization",
        "Basic " + Buffer.from(id + ":" + passwords.get(id)).toString("base64"),
      );
      if (init.method === "POST") headers.set("Origin", origin);
      return nativeFetch(new URL(path, base), {
        ...init,
        headers,
        signal: AbortSignal.timeout(5000),
      });
    }
    const prefix = "/api/norilu/conversations/";
    const message = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"input":"What needs attention?"}',
    };
    for (const [id, other] of [
      ["north", "south"],
      ["south", "north"],
    ]) {
      assert.equal((await request(id, prefix + other)).status, 404);
      assert.equal((await request(id, prefix + other + "/messages", message)).status, 404);
      assert.equal(
        (await request(id, prefix + id + "/messages", message, "https://another.example")).status,
        403,
      );
      const before = await (await request(id, prefix + id)).json();
      assert.equal(validSnapshot(before), true, JSON.stringify(validSnapshot.errors));
      assert.deepEqual(before.turns, []);

      let stream;
      globalThis.fetch = async (path, init) => {
        const response = await request(id, path, init);
        if (init?.method === "POST") stream = response.clone().text();
        return response;
      };
      try {
        const chat = createConversation(id);
        const states = [];
        chat.subscribe((state) => states.push(state));
        await chat.refresh();
        await chat.send("What needs attention?");
        const text = await stream;
        assert.doesNotMatch(text, /FIXTURE_INTERNAL_DETAIL|internal_only|tool\.activity|session_id|Bearer/);
        const events = text
          .trim()
          .split("\n\n")
          .map((line) => JSON.parse(line.slice(6)));
        assert.deepEqual(
          events.map(({ type }) => type),
          ["progress", "tool", "step", "tool", "tool", "tool", "step", "text", "result"],
        );
        const steps = events.filter(({ type }) => type === "step");
        assert.deepEqual(steps, [
          { type: "step", stepId: "response-1", text: "Checking upcoming tasks and milestones." },
          { type: "step", stepId: "response-2", text: "Summarizing the work that needs attention." },
        ]);
        assert.ok(events.filter(({ type }) => type === "tool").every(({ stepId }) => stepId === steps[0].stepId));
        const tools = events.filter(({ type }) => type === "tool").map(({ toolCall }) => toolCall);
        assert.deepEqual(
          tools.map(({ toolName, status }) => [toolName, status]),
          [
            ["listTasks", "running"], ["listTasks", "completed"],
            ["listMilestones", "running"], ["listMilestones", "completed"],
          ],
        );
        assert.equal(tools[0].toolCallId, tools[1].toolCallId);
        assert.equal(tools[2].toolCallId, tools[3].toolCallId);
        assert.notEqual(tools[0].toolCallId, tools[2].toolCallId);
        for (const event of events) {
          assert.equal(validEvent(event), true, JSON.stringify(validEvent.errors));
        }
        const [turn] = chat.getSnapshot().conversation.turns;
        assert.equal(turn.status, "completed");
        assert.equal(turn.input, "What needs attention?");
        assert.match(turn.output, new RegExp("^" + id, "i"));
        assert.deepEqual(turn.toolCalls, [tools[1], tools[3]]);
        assert.deepEqual(turn.steps, steps.map(({ stepId, text }, index) => ({
          id: stepId, text, toolCalls: index === 0 ? turn.toolCalls : [],
        })));
        assert.ok(states.some(({ messages }) => {
          const step = messages.at(-1)?.steps?.[0];
          return step?.id === steps[0].stepId && step.text === steps[0].text &&
            step.toolCalls[0]?.status === "running";
        }));
        assert.ok(states.some(({ pendingText }) => pendingText === turn.output));
        assert.equal(chat.getSnapshot().pendingText, "");
        const reloaded = createConversation(id);
        await reloaded.refresh();
        assert.deepEqual(reloaded.getSnapshot().conversation.turns, [turn]);
        assert.deepEqual(reloaded.getSnapshot().messages.at(-1).steps, turn.steps);
        assert.deepEqual(reloaded.getSnapshot().messages.at(-1).toolCalls, turn.toolCalls);
        reloaded.dispose();
        chat.dispose();
      } finally {
        globalThis.fetch = nativeFetch;
      }
    }
    for (const id of passwords.keys()) {
      const saved = await (await request(id, prefix + id)).json();
      assert.equal(validSnapshot(saved), true, JSON.stringify(validSnapshot.errors));
      assert.doesNotMatch(JSON.stringify(saved), /FIXTURE_INTERNAL_DETAIL|internal_only|session_id|Bearer/);
      assert.equal(saved.turns.length, 1);
      assert.match(saved.turns[0].output, new RegExp("^" + id, "i"));
    }
    console.log(
      "Demo passed: streamed steps and tool calls, restored timeline and replies, and cross-project read/write rejection",
    );
  } finally {
    clearTimeout(deadline);
    child.kill();
    await closed;
  }
}

const [executable] = process.argv.slice(2);
if (!executable) throw new Error("Pass the built Go demo executable.");
await checkDemo(resolve(executable), browserOpenAPI);
