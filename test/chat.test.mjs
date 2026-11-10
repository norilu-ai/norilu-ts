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
  chat.subscribe((state) => progress.push(state));
  await assert.rejects(chat.send("Question"), OutcomeUnknownError);
  assert.ok(
    progress.some(
      ({ pendingText, canSend, canRefresh }) =>
        pendingText === "Partial" && !canSend && !canRefresh,
    ),
  );
  const unconfirmed = chat.getSnapshot();
  assert.equal(unconfirmed.phase, "unconfirmed");
  assert.equal(unconfirmed.canSend, false);
  assert.equal(unconfirmed.canRefresh, true);
  await assert.rejects(chat.send("Question"), /Check the current reply/);
  await chat.refresh();
  assert.deepEqual(chat.getSnapshot().conversation.turns, [saved]);
  assert.equal(chat.getSnapshot().pendingText, "");
  assert.equal(chat.getSnapshot().canSend, true);
  assert.deepEqual(requests, [
    ["/api/norilu/conversations/sample/messages", "POST"],
    ["/api/norilu/conversations/sample", undefined],
  ]);
});

test("the store blocks overlapping requests and sends during approval", async (t) => {
  const approval = { id: "turn-1", status: "requires_action", output: null };
  const mocked = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ id: "sample", status: "requires_action", turns: [approval] }),
  );
  const chat = createConversation("sample");
  const loading = chat.refresh();
  assert.equal(chat.getSnapshot().canSend, false);
  assert.equal(chat.getSnapshot().canRefresh, false);
  await assert.rejects(chat.send("Question"), /request is already active/);
  await loading;
  assert.equal(chat.getSnapshot().canSend, false);
  assert.equal(chat.getSnapshot().canRefresh, true);
  await assert.rejects(chat.send("Question"), /Check the current reply/);
  assert.equal(mocked.mock.callCount(), 1);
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
  assert.equal(chat.getSnapshot().canSend, false);
  assert.equal(chat.getSnapshot().canRefresh, false);
  assert.equal(mocked.mock.callCount(), 1);
});
