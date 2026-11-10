import assert from "node:assert/strict";
import { test } from "node:test";
import { ChatHTTPError, createConversation, OutcomeUnknownError } from "@norilu/client";
import { createConversationStore } from "@norilu/core";

test("a broken stream requires a snapshot and never repeats the POST", async (t) => {
  const saved = { id: "turn-1", status: "completed", output: "Saved reply" };
  const requests = [];
  t.mock.method(globalThis, "fetch", async (path, init) => {
    requests.push([path, init.method]);
    assert.equal(init.credentials, "same-origin");
    assert.equal(init.mode, "same-origin");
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

test("the stream updates one tool call and the snapshot restores both messages", async (t) => {
  const running = {
    toolCallId: "weather-1",
    toolName: "getWeather",
    status: "running",
    args: { city: "Montréal" },
  };
  const completed = { ...running, status: "completed", result: { temperature: 17 } };
  const saved = {
    id: "turn-1",
    input: "What is the weather?",
    status: "completed",
    output: "It's 17 °C.",
    toolCalls: [completed],
  };
  const frames = [
    { type: "progress" },
    { type: "tool", toolCall: { ...running, detail: "internal data" } },
    { type: "tool", toolCall: { ...completed, args: undefined } },
    { type: "text", delta: saved.output },
    { type: "result", turn: { ...saved, input: undefined, toolCalls: undefined } },
  ];
  const bytes = Buffer.from(frames.map((frame) => "data: " + JSON.stringify(frame) + "\n\n").join(""));
  const split = bytes.indexOf(Buffer.from("é")) + 1;
  t.mock.method(globalThis, "fetch", async (_, init) => {
    if (init.method !== "POST") {
      return Response.json({ id: "sample", status: "idle", turns: [saved] });
    }
    assert.equal(new Headers(init.headers).get("X-CSRF-Token"), "signed-in");
    assert.deepEqual(JSON.parse(init.body), { input: saved.input });
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(bytes.subarray(0, split));
        controller.enqueue(bytes.subarray(split));
        controller.close();
      },
    });
    return new Response(body, { headers: { "Content-Type": "text/event-stream; charset=utf-8" } });
  });

  const chat = createConversation("sample", { csrfToken: () => "signed-in" });
  const updates = [];
  chat.subscribe((state) => updates.push(state.messages));
  await chat.send(saved.input);
  assert.ok(updates.some((messages) => messages.at(-1)?.toolCalls?.[0]?.status === "running"));
  assert.ok(updates.some((messages) => messages.at(-1)?.toolCalls?.[0]?.status === "completed"));
  const [userId, assistantId] = updates[0].map(({ id }) => id);
  const expected = [
    { id: userId, role: "user", text: saved.input },
    {
      id: assistantId,
      role: "assistant",
      status: "completed",
      text: saved.output,
      toolCalls: [completed],
      steps: [{ id: "work", toolCalls: [completed] }],
    },
  ];
  assert.deepEqual(chat.getSnapshot().messages, expected);
  await chat.refresh();
  assert.deepEqual(chat.getSnapshot().messages, expected);
  const reloaded = createConversation("sample");
  await reloaded.refresh();
  assert.deepEqual(
    reloaded.getSnapshot().messages.map(({ id, ...message }) => message),
    expected.map(({ id, ...message }) => message),
  );
  chat.dispose();
  assert.deepEqual(updates.at(-1), []);
});

test("a confirmed HTTP rejection allows the user to correct and send again", async (t) => {
  const rejected = Response.json({ error: { code: "invalid_message" } }, { status: 400 });
  const fetch = t.mock.method(globalThis, "fetch", async () => rejected);
  const chat = createConversation("sample");
  await assert.rejects(chat.send("Question"), { status: 400 });
  const { phase, error, canSend, messages } = chat.getSnapshot();
  assert.equal(phase, "error");
  assert.equal(error.status, 400);
  assert.equal(canSend, true);
  assert.deepEqual(messages, []);
  assert.equal(fetch.mock.callCount(), 1);
});

test("a limit response preserves the safe code and retry delay without resending", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json(
    { error: { code: "daily_turn_limit", message: "Private upstream detail" } },
    { status: 429, headers: { "Retry-After": "120" } },
  ));
  const chat = createConversation("sample");
  await assert.rejects(chat.send("Question"), {
    status: 429, code: "daily_turn_limit", retryAfter: 120,
  });
  assert.ok(chat.getSnapshot().error instanceof ChatHTTPError);
  assert.doesNotMatch(chat.getSnapshot().error.message, /Private upstream detail/);
  assert.equal(fetch.mock.callCount(), 1);
});

test("the adapter base URL applies to snapshots and reply streams", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async (_, init) => {
    assert.equal(init.redirect, "error");
    assert.equal(new Headers(init.headers).has("authorization"), false);
    return init.method === "POST"
      ? new Response('data: {"type":"result","turn":{"id":"turn-1","status":"completed","output":"Saved"}}\n\n', {
          headers: { "Content-Type": "text/event-stream" },
        })
      : Response.json({ id: "sample", status: "idle", turns: [] });
  });

  for (const [baseURL, prefix, mode, credentials] of [
    ["/preview/", "/preview", "same-origin", undefined],
    ["https://chat.example.test/preview/", "https://chat.example.test/preview", "cors", undefined],
    ["https://chat.example.test/", "https://chat.example.test", "cors", "include"],
  ]) {
    const chat = createConversation("sample", { baseURL, credentials });
    await chat.refresh();
    await chat.send("Question");
    const calls = fetch.mock.calls.slice(-2).map(({ arguments: [url, init] }) =>
      [url, init.method, init.mode, init.credentials],
    );
    const path = prefix + "/api/norilu/conversations/sample";
    assert.deepEqual(calls, [
      [path, undefined, mode, credentials ?? "same-origin"],
      [path + "/messages", "POST", mode, credentials ?? "same-origin"],
    ]);
  }
});

test("ambiguous or credential-bearing adapter URLs are rejected", () => {
  for (const baseURL of [
    "//other.example",
    "/\\other.example",
    "/prefix/..//other.example",
    "http://127.0.0.1.other.example",
    "https://user:secret@other.example",
    "https://other.example/prefix?query",
    "https://other.example/prefix#",
  ]) {
    assert.throws(() => createConversation("sample", { baseURL }), /application adapter/);
  }
});

test("an active reply follows saved updates through a temporary read failure without sending again", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const running = { toolCallId: "call-1", toolName: "listTasks", status: "running" };
  const step = { id: "read-tasks", text: "Checking tasks.", toolCalls: [running] };
  const turn = { id: "turn-1", status: "in_progress", input: "Question", output: null, steps: [step] };
  const active = { id: "sample", status: "in_progress", turns: [turn] };
  const completedStep = { ...step, toolCalls: [{ ...running, status: "completed" }] };
  const saved = { ...turn, status: "completed", output: "Saved reply", steps: [completedStep] };
  const read = t.mock.fn(async () => ({ ...active, status: "idle", turns: [saved] }));
  read.mock.mockImplementationOnce(async () => active, 0);
  read.mock.mockImplementationOnce(async () => { throw new ChatHTTPError(503); }, 1);
  const send = t.mock.fn();
  const chat = createConversationStore("sample", { read, send }, { followActive: true });
  const settled = Promise.withResolvers();
  chat.subscribe(({ messages, conversation }) => {
    if (conversation?.status === "idle") settled.resolve(messages);
  });

  await chat.refresh();
  assert.deepEqual(chat.getSnapshot().messages.at(-1).steps, [step]);
  assert.equal(chat.getSnapshot().canSend, false);
  t.mock.timers.tick(2999);
  assert.equal(read.mock.callCount(), 1);
  t.mock.timers.tick(1);
  await Promise.resolve();
  assert.equal(read.mock.callCount(), 2);
  assert.equal(chat.getSnapshot().error, null);
  assert.equal(chat.getSnapshot().canSend, false);
  assert.deepEqual(chat.getSnapshot().messages.at(-1).steps, [step]);
  t.mock.timers.tick(3000);
  const messages = await settled.promise;
  assert.deepEqual(messages.at(-1).steps, [completedStep]);
  assert.equal(messages.at(-1).text, saved.output);
  assert.equal(chat.getSnapshot().canSend, true);
  t.mock.timers.tick(30000);
  assert.equal(read.mock.callCount(), 3);
  assert.equal(send.mock.callCount(), 0);
});

for (const failures of [[403], [503, 503]]) {
  test(`active reply following stops after HTTP ${failures.join(", ")}`, async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const active = { id: "sample", status: "in_progress", turns: [] };
    const read = t.mock.fn(async () => active);
    for (const [index, status] of failures.entries()) {
      read.mock.mockImplementationOnce(async () => { throw new ChatHTTPError(status); }, index + 1);
    }
    const send = t.mock.fn();
    const chat = createConversationStore("sample", { read, send }, { followActive: true });
    await chat.refresh();
    for (const _ of failures) {
      t.mock.timers.tick(3000);
      await Promise.resolve();
    }
    const { error, canRefresh, canSend } = chat.getSnapshot();
    assert.equal(error?.status, failures.at(-1));
    assert.equal(canRefresh, true);
    assert.equal(canSend, false);
    t.mock.timers.tick(30000);
    assert.equal(read.mock.callCount(), failures.length + 1);
    assert.equal(send.mock.callCount(), 0);
  });
}

test("active reply following is opt-in and stops when the store is disposed", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const read = t.mock.fn(async () => ({ id: "sample", status: "in_progress", turns: [] }));
  const transport = { read, send: t.mock.fn() };
  await createConversationStore("sample", transport).refresh();
  t.mock.timers.tick(30000);
  assert.equal(read.mock.callCount(), 1);

  const chat = createConversationStore("sample", transport, { followActive: true });
  await chat.refresh();
  chat.dispose();
  t.mock.timers.tick(30000);
  assert.equal(read.mock.callCount(), 2);
});
