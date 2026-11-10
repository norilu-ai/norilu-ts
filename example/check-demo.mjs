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
        assert.doesNotMatch(text, /FIXTURE_INTERNAL_DETAIL|tool\.activity|session_id|Bearer/);
        const events = text
          .trim()
          .split("\n\n")
          .map((line) => JSON.parse(line.slice(6)));
        assert.deepEqual(
          events.map(({ type }) => type),
          ["progress", "text", "result"],
        );
        for (const event of events) {
          assert.equal(validEvent(event), true, JSON.stringify(validEvent.errors));
        }
        const [turn] = chat.getSnapshot().conversation.turns;
        assert.equal(turn.status, "completed");
        assert.match(turn.output, new RegExp("^" + id, "i"));
        assert.ok(states.some(({ pendingText }) => pendingText === turn.output));
        assert.equal(chat.getSnapshot().pendingText, "");
        await chat.refresh();
        assert.deepEqual(chat.getSnapshot().conversation.turns, [turn]);
        chat.dispose();
      } finally {
        globalThis.fetch = nativeFetch;
      }
    }
    for (const id of passwords.keys()) {
      const saved = await (await request(id, prefix + id)).json();
      assert.equal(validSnapshot(saved), true, JSON.stringify(validSnapshot.errors));
      assert.equal(saved.turns.length, 1);
      assert.match(saved.turns[0].output, new RegExp("^" + id, "i"));
    }
    console.log(
      "Demo passed: two project bindings, cross-project read/write rejection, projected streams and saved replies",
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
