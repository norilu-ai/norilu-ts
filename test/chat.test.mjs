import assert from "node:assert/strict";
import { test } from "node:test";
import { createConversation, OutcomeUnknownError } from "../dist/index.js";

test("a broken stream requires a snapshot and never repeats the POST", async (t) => {
  const saved = { id: "turn-1", status: "completed", output: "Saved reply" };
  const requests = [];
  t.mock.method(globalThis, "fetch", async (path, init) => {
    requests.push([path, init.method]);
    assert.equal(init.credentials, "same-origin");
    assert.equal(init.redirect, "error");
    assert.equal(new Headers(init.headers).has("authorization"), false);
    return init.method === "POST"
      ? new Response('data: {"type":"text","delta":"Partial"}\n\n', {
          headers: { "content-type": "text/event-stream" },
        })
      : Response.json({ id: "sample", status: "idle", turns: [saved] });
  });
  const chat = createConversation("sample");
  const progress = [];
  chat.subscribe(() => progress.push(chat.getSnapshot()));
  await assert.rejects(chat.send("Question"), OutcomeUnknownError);
  assert.ok(progress.some(({ pendingText }) => pendingText === "Partial"));
  assert.equal(chat.getSnapshot().phase, "unconfirmed");
  await assert.rejects(chat.send("Question"), /Check the current reply/);
  await chat.refresh();
  assert.deepEqual(chat.getSnapshot().conversation.turns, [saved]);
  assert.equal(chat.getSnapshot().pendingText, "");
  assert.deepEqual(requests, [
    ["/api/norilu/conversations/sample/messages", "POST"],
    ["/api/norilu/conversations/sample", undefined],
  ]);
});

test("account switch discards a late response and prevents new requests", async (t) => {
  const { promise, resolve } = Promise.withResolvers();
  const mocked = t.mock.method(globalThis, "fetch", async () => promise);
  const chat = createConversation("sample");
  const loading = chat.refresh();
  chat.dispose();
  resolve(Response.json({ id: "sample", status: "idle", turns: [] }));
  await loading;
  await assert.rejects(chat.send("Question"), { name: "AbortError" });
  assert.equal(chat.getSnapshot().conversation, null);
  assert.equal(mocked.mock.callCount(), 1);
});
