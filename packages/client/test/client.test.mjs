import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import { readFile, mkdtemp, mkdir, symlink, writeFile, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createNoriluClient, NoriluClientError } from "../dist/esm/index.js";
import {
  agentId,
  summary,
  snapshot,
  result,
  saved,
  activity,
  ui,
  artifact,
  fixture,
  json,
  error,
  events,
} from "./fixture.mjs";
const token = "nrl_bt_browser";
const options = (baseUrl, extra = {}) => ({ baseUrl, getToken: async () => token, ...extra });
const begin = { type: "turn.started", turn_id: "turn_1", session_id: "sess_private" };

test("direct HTTP: create, canonical fragmented SSE, exact mixed approvals and stable history selectors", async (t) => {
  const pending = result({
    status: "requires_action",
    output: "Review this",
    approvals: [
      { call_id: "call_1", name: "refund", arguments: '{"cents":500}' },
      { call_id: "call_2", name: "email", arguments: '{"to":"customer"}' },
    ],
  });
  const { baseUrl, requests } = await fixture(t, async (req, res) => {
    assert.equal(req.headers.authorization, "Bearer " + token);
    if (req.path === "/threads") {
      assert.deepEqual(Object.keys(req.body), ["agent_id", "idempotency_key"]);
      assert.equal(req.body.agent_id, agentId);
      return json(res, snapshot(), 201);
    }
    if (req.path.endsWith("/messages")) {
      assert.deepEqual(req.body, {
        input: "Hello",
        idempotency_key: "message_1",
        file_ids: [],
        stream: true,
      });
      return events(
        res,
        [
          begin,
          { type: "tool.activity", activity: activity("started", 10) },
          { type: "output_text.delta", delta: "Hé🦊" },
          { type: "tool.activity", activity: activity("returned", 40) },
          { type: "turn.requires_action", turn: pending },
        ],
        { fragmented: true },
      );
    }
    assert.equal(req.path, "/threads/thr_11111111-1111-1111-1111-111111111111/decisions");
    assert.equal(req.body.turn_id, "turn_1");
    assert.deepEqual(req.body.decisions, [
      { call_id: "call_1", approve: true },
      { call_id: "call_2", approve: false },
    ]);
    assert.equal(req.body.stream, true);
    return events(res, [
      { ...begin, turn_id: "turn_2" },
      {
        type: "turn.completed",
        turn: result({ id: "turn_2", output: "Refund approved; email denied" }),
      },
    ]);
  });
  const client = createNoriluClient(options(baseUrl));
  t.after(() => client.dispose());
  const thread = client.thread({ agentId });
  const messages = thread.select((state) => state.messages);
  const text = thread.select((state) => state.activeStream?.text ?? "");
  let textChange = 0,
    historyDuringDelta;
  const unsub = text.subscribe(() => {
    textChange++;
    if (text.getSnapshot()) historyDuringDelta = messages.getSnapshot();
  });
  await thread.send(" Hello ", { idempotencyKey: "message_1" });
  unsub();
  assert.ok(textChange >= 2);
  assert.equal(historyDuringDelta[0].text, "Hello");
  assert.equal(thread.getSnapshot().status, "requires_action");
  assert.equal(thread.getSnapshot().pendingApproval.calls[0].arguments, '{"cents":500}');
  assert.deepEqual(
    thread.getSnapshot().messages[1].toolCalls.map(({ callId, status }) => [callId, status]),
    [
      ["call_1", "requires_action"],
      ["call_2", "requires_action"],
    ],
  );
  assert.equal(thread.getSnapshot().messages[1].toolCalls[0].durationMs, 30);
  await assert.rejects(
    thread.approve([{ call_id: "call_1", approve: true }]),
    /every exact pending call/,
  );
  await assert.rejects(
    thread.approve([
      { call_id: "call_1", approve: true },
      { call_id: "call_1", approve: false },
    ]),
    /every exact pending call/,
  );
  await thread.approve([
    { call_id: "call_1", approve: true },
    { call_id: "call_2", approve: false },
  ]);
  assert.equal(thread.getSnapshot().pendingApproval, null);
  assert.equal(thread.getSnapshot().status, "idle");
  assert.equal(thread.getSnapshot().messages.at(-1).text, "Refund approved; email denied");
  assert.equal(requests.length, 3);
});

for (const approved of [true, false])
  test(
    (approved ? "approveAll" : "denyAll") + " handles multiple calls and guards stale decisions",
    async (t) => {
      const pending = result({
        status: "requires_action",
        approvals: [
          { call_id: "call_1", name: "write", arguments: "{}" },
          { call_id: "call_2", name: "send", arguments: "{}" },
        ],
      });
      let decisions = 0;
      const { baseUrl } = await fixture(t, async (req, res) => {
        if (req.method === "GET") return json(res, snapshot([saved(pending)], "requires_action"));
        decisions++;
        assert.deepEqual(
          req.body.decisions,
          pending.approvals.map(({ call_id }) => ({ call_id, approve: approved })),
        );
        return events(res, [
          { ...begin, turn_id: "turn_2" },
          { type: "turn.completed", turn: result({ id: "turn_2" }) },
        ]);
      });
      const client = createNoriluClient(options(baseUrl));
      t.after(() => client.dispose());
      const thread = client.thread({
        agentId,
        threadId: "thr_11111111-1111-1111-1111-111111111111",
      });
      await thread.refresh();
      await (approved ? thread.approveAll() : thread.denyAll());
      await assert.rejects(thread.approveAll(), /No pending approval/);
      assert.equal(decisions, 1);
    },
  );

test("JSON fragments and UI previews stay separate from final typed output and history", async (t) => {
  const { baseUrl } = await fixture(t, async (req, res) => {
    if (req.method === "GET")
      return json(res, snapshot([saved(result({ id: "old", output: "History" }))]));
    return events(
      res,
      [
        begin,
        { type: "output_json.delta", delta: '{"data":', response_index: 0 },
        { type: "output_json.delta", delta: '{"other":1}', response_index: 1 },
        { type: "output_json.delta", delta: "42}", response_index: 0 },
        { type: "output_ui.preview", value: ui, response_index: 2 },
        { type: "turn.completed", turn: result({ output: ui, artifacts: [artifact] }) },
      ],
      { fragmented: true },
    );
  });
  const client = createNoriluClient(options(baseUrl));
  t.after(() => client.dispose());
  const thread = client.thread({ agentId, threadId: "thr_11111111-1111-1111-1111-111111111111" });
  await thread.refresh();
  const selection = thread.store.select(
    (s) => s.messages.slice(0, 2),
    (a, b) => a.length === b.length && a.every((item, i) => item === b[i]),
  );
  const history = selection.getSnapshot();
  let changes = 0;
  const unsub = selection.subscribe(() => changes++);
  const jsonSeen = [],
    previewSeen = [];
  const streamUnsub = thread
    .select((s) => s.activeStream)
    .subscribe(() => {
      const stream = thread.getSnapshot().activeStream;
      if (stream?.json[0]) jsonSeen.push(stream.json[0]);
      if (stream?.uiPreview) previewSeen.push(stream.uiPreview);
    });
  await thread.send("Structured output");
  unsub();
  streamUnsub();
  assert.equal(selection.getSnapshot(), history);
  assert.equal(changes, 0);
  assert.ok(jsonSeen.includes('{"data":42}'));
  assert.deepEqual(previewSeen.at(-1), ui);
  assert.deepEqual(thread.getSnapshot().messages.at(-1).output, ui);
  assert.deepEqual(thread.getSnapshot().messages.at(-1).ui, ui);
  assert.deepEqual(thread.getSnapshot().messages.at(-1).artifacts, [artifact]);
  assert.equal(thread.getSnapshot().activeStream, null);
});

test("disconnect never retries writes; refresh recovers authoritative turns and permits a new send", async (t) => {
  let posts = 0,
    reads = 0;
  const { baseUrl, requests } = await fixture(t, async (req, res) => {
    if (req.path.includes("/operations/"))
      return json(res, {
        request_key: "stable_key",
        kind: "message",
        turn_id: "turn_1",
        status: "completed",
      });
    if (req.method === "GET") {
      reads++;
      return json(res, snapshot([saved()]));
    }
    posts++;
    if (posts === 1) {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.end(
        'data: {"type":"turn.started","turn_id":"turn_1","session_id":"sess_private"}\n\ndata: {"type":"output_text.delta","delta":"Partial"}\n\n',
      );
      return;
    }
    return events(res, [
      { ...begin, turn_id: "turn_2" },
      { type: "turn.completed", turn: result({ id: "turn_2" }) },
    ]);
  });
  const client = createNoriluClient(options(baseUrl));
  t.after(() => client.dispose());
  const thread = client.thread({ agentId, threadId: "thr_11111111-1111-1111-1111-111111111111" });
  await assert.rejects(thread.send("Hello", { idempotencyKey: "stable_key" }), {
    code: "stream_interrupted",
  });
  assert.equal(thread.getSnapshot().status, "unconfirmed");
  assert.equal(thread.getSnapshot().activeStream.text, "Partial");
  await assert.rejects(thread.send("Again"), /refresh/);
  assert.equal(posts, 1);
  await thread.refresh();
  assert.equal(reads, 1);
  assert.equal(thread.getSnapshot().messages.length, 2);
  assert.equal(thread.getSnapshot().messages[1].text, "Saved reply");
  await thread.send("Next", { idempotencyKey: "next_key" });
  assert.equal(posts, 2);
  assert.deepEqual(
    requests.filter(({ method }) => method === "POST").map(({ body }) => body.idempotency_key),
    ["stable_key", "next_key"],
  );
});

test("expiry refresh is once and preserves write payload; revocation never calls getToken again", async (t) => {
  let minted = 0;
  const { baseUrl, requests } = await fixture(t, async (req, res) => {
    if (req.path.endsWith("/messages")) {
      if (req.headers.authorization === "Bearer nrl_bt_1") return error(res, "token_expired");
      return events(res, [begin, { type: "turn.completed", turn: result() }]);
    }
    return error(res, "token_revoked");
  });
  const client = createNoriluClient(
    options(baseUrl, { getToken: async () => "nrl_bt_" + ++minted }),
  );
  t.after(() => client.dispose());
  const thread = client.thread({ agentId, threadId: "thr_11111111-1111-1111-1111-111111111111" });
  await thread.send("Hello", { idempotencyKey: "expiry_key" });
  assert.equal(minted, 2);
  assert.deepEqual(requests[0].body, requests[1].body);
  await assert.rejects(thread.refresh(), { code: "token_revoked" });
  await assert.rejects(thread.refresh(), { code: "token_revoked" });
  assert.equal(minted, 2);
  assert.equal(requests.length, 3);
});

test("token metadata proactively refreshes, concurrent reads share minting, secret credentials fail before transport", async (t) => {
  let minted = 0,
    release;
  const wait = new Promise((resolve) => {
    release = resolve;
  });
  const { baseUrl, requests } = await fixture(t, (_req, res) => json(res, snapshot()));
  const client = createNoriluClient(
    options(baseUrl, {
      getToken: async () => {
        minted++;
        await wait;
        return {
          token: "nrl_bt_" + minted,
          expires_at: new Date(Date.now() + 10_000).toISOString(),
        };
      },
    }),
  );
  t.after(() => client.dispose());
  const a = client.threads.get("thr_11111111-1111-1111-1111-111111111111"),
    b = client.threads.get("thr_11111111-1111-1111-1111-111111111111");
  release();
  await Promise.all([a, b]);
  assert.equal(minted, 1);
  await client.threads.get("thr_11111111-1111-1111-1111-111111111111");
  assert.equal(minted, 2);
  for (const credential of ["nrl_sk_secret", "nrl_agent_old", "nrl_mgmt_secret"]) {
    const bad = createNoriluClient(options(baseUrl, { getToken: async () => credential }));
    await assert.rejects(bad.threads.get("thr_11111111-1111-1111-1111-111111111111"), {
      code: "invalid_client_token",
    });
    bad.dispose();
  }
  assert.equal(requests.length, 3);
});

test("permission redaction guards approvals and keeps safe pending identities", async (t) => {
  const pending = result({
    status: "requires_action",
    can_approve: false,
    approvals: [{ call_id: "call_1", name: "refund", arguments: null }],
  });
  const { baseUrl, requests } = await fixture(t, (req, res) =>
    req.method === "GET"
      ? json(res, snapshot([saved(pending)], "requires_action", { can_approve: false }))
      : events(res, [begin, { type: "turn.requires_action", turn: pending }]),
  );
  const client = createNoriluClient(options(baseUrl));
  t.after(() => client.dispose());
  const thread = client.thread({ agentId, threadId: "thr_11111111-1111-1111-1111-111111111111" });
  await thread.refresh();
  assert.equal(thread.getSnapshot().pendingApproval.calls[0].arguments, null);
  await assert.rejects(thread.approveAll(), { code: "approval_permission_required" });
  assert.equal(requests.length, 1);
  const live = client.thread({ agentId, threadId: "thr_11111111-1111-1111-1111-111111111111" });
  await live.send("Review");
  assert.equal(live.getSnapshot().pendingApproval.canApprove, false);
  await assert.rejects(live.denyAll(), { code: "approval_permission_required" });
  assert.equal(requests.length, 2);
});

test("HTTP errors preserve machine codes and Retry-After, and uncertain gateway failures block new writes", async (t) => {
  let code = "rate_limit";
  const { baseUrl } = await fixture(t, (_req, res) =>
    error(res, code, code === "rate_limit" ? 429 : 503, { "Retry-After": "3" }),
  );
  const client = createNoriluClient(options(baseUrl));
  t.after(() => client.dispose());
  const thread = client.thread({ agentId, threadId: "thr_11111111-1111-1111-1111-111111111111" });
  await assert.rejects(
    thread.send("Hello"),
    (error) =>
      error instanceof NoriluClientError &&
      error.code === "rate_limit" &&
      error.retryAfterSeconds === 3,
  );
  assert.equal(thread.getSnapshot().status, "error");
  code = "gateway_unavailable";
  await assert.rejects(thread.send("Retry"), { code: "gateway_unavailable" });
  assert.equal(thread.getSnapshot().status, "unconfirmed");
});

test("thread resources, binary file ownership references, authorized artifacts and feedback", async (t) => {
  const { baseUrl, requests } = await fixture(t, (req, res) => {
    if (req.path === "/threads")
      return req.method === "GET"
        ? json(res, { data: [summary], next_cursor: null })
        : json(res, snapshot(), 201);
    if (req.path.endsWith("/files")) {
      assert.equal(req.headers["content-type"], "application/octet-stream");
      assert.equal(decodeURIComponent(req.headers["x-norilu-file-name"]), "請求%.txt");
      assert.equal(req.bytes.toString(), "Invoice");
      return json(res, artifact, 201);
    }
    if (req.path.endsWith("/messages")) {
      assert.deepEqual(req.body.file_ids, [artifact.id]);
      return events(res, [begin, { type: "turn.completed", turn: result() }]);
    }
    if (req.path.includes("/artifacts/")) {
      res.writeHead(200, { "Content-Type": "text/plain" });
      return res.end("Invoice");
    }
    if (req.path.endsWith("/issues")) {
      assert.equal(typeof req.body.idempotency_key, "string");
      assert.ok(req.body.idempotency_key.length >= 8);
      assert.deepEqual(req.body, {
        turn_id: "turn_1",
        idempotency_key: req.body.idempotency_key,
        reason: "Wrong invoice",
        expected_behavior: "Confirm its ID",
      });
      return json(res, { id: "issue_1" }, 201);
    }
    if (req.method === "DELETE") {
      res.writeHead(204);
      return res.end();
    }
    return json(res, snapshot([saved()], "idle", { artifacts: [artifact] }));
  });
  const client = createNoriluClient(options(baseUrl));
  t.after(() => client.dispose());
  await client.threads.list();
  assert.equal(client.threads.getSnapshot().threads.length, 1);
  const thread = client.thread({ agentId });
  const uploaded = await thread.uploadFile(new Blob(["Invoice"]), "請求%.txt");
  assert.equal(uploaded.id, artifact.id);
  await thread.send("Read invoice", { fileIds: [uploaded.id] });
  await thread.refresh();
  assert.deepEqual(thread.getSnapshot().messages[1].artifacts, [artifact]);
  assert.equal(await (await thread.downloadArtifact(artifact.id)).text(), "Invoice");
  await thread.reportIssue("turn_1", {
    reason: "Wrong invoice",
    expectedBehavior: "Confirm its ID",
  });
  await client.threads.get("thr_11111111-1111-1111-1111-111111111111");
  await client.threads.delete("thr_11111111-1111-1111-1111-111111111111");
  assert.equal(client.threads.getSnapshot().threads.length, 0);
  assert.ok(requests.every(({ headers }) => headers.authorization === "Bearer " + token));
});

test("cancel is independent of active stream; disposal clears state and aborts an in-flight read", async (t) => {
  let streaming, streamResponse;
  const started = new Promise((resolve) => {
    streaming = resolve;
  });
  const { baseUrl } = await fixture(t, async (req, res) => {
    if (req.path.endsWith("/messages")) {
      streamResponse = res;
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.write("data: " + JSON.stringify(begin) + "\n\n");
      streaming();
      return;
    }
    if (req.path.endsWith("/cancel")) {
      json(res, { cancelling: true });
      streamResponse.end(
        "data: " +
          JSON.stringify({
            type: "turn.cancelled",
            turn_id: "turn_1",
            error: { code: "cancelled", message: "Cancelled" },
          }) +
          "\n\n",
      );
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.flushHeaders();
  });
  const client = createNoriluClient(options(baseUrl));
  const thread = client.thread({ agentId, threadId: "thr_11111111-1111-1111-1111-111111111111" });
  const sending = thread.send("Run");
  await started;
  await thread.cancel();
  await sending;
  assert.equal(thread.getSnapshot().messages.at(-1).status, "cancelled");
  const refreshing = thread.refresh();
  client.dispose();
  await assert.rejects(refreshing, { name: "AbortError" });
  assert.equal(thread.getSnapshot().threadId, null);
  assert.deepEqual(thread.getSnapshot().messages, []);
  await assert.rejects(thread.send("Again"), { name: "AbortError" });
});

test("publishable CommonJS and ESM artifacts contain no browser-only globals", async () => {
  const require = createRequire(import.meta.url);
  assert.equal(typeof require("../dist/cjs/index.js").createNoriluClient, "function");
  for (const file of ["index", "theme", "transport", "stream", "store"]) {
    const source = await readFile(new URL("../dist/esm/" + file + ".js", import.meta.url), "utf8");
    assert.doesNotMatch(source, /\b(?:window|document|localStorage|sessionStorage)\b/);
  }
  const directory = await mkdtemp(join(tmpdir(), "norilu-client-consumer-"));
  try {
    await mkdir(join(directory, "node_modules/@norilu"), { recursive: true });
    await symlink(
      fileURLToPath(new URL("../", import.meta.url)),
      join(directory, "node_modules/@norilu/client"),
      "dir",
    );
    await writeFile(
      join(directory, "package.json"),
      JSON.stringify({ private: true, type: "module" }),
    );
    await writeFile(
      join(directory, "esm.mts"),
      'import {createNoriluClient} from "@norilu/client"; const client=createNoriluClient({getToken:async()=>"nrl_bt_test"}); client.threads.getSnapshot();',
    );
    await writeFile(
      join(directory, "cjs.cts"),
      'import client = require("@norilu/client"); import type {ThreadSnapshot,OperationReceipt} from "@norilu/client/contract"; const value:ThreadSnapshot|null=null; const operation:OperationReceipt|null=null; void value; void operation; client.createNoriluClient({getToken:async()=>"nrl_bt_test"});',
    );
    const pkgRequire = createRequire(import.meta.url);
    execFileSync(
      process.execPath,
      [
        pkgRequire.resolve("typescript/bin/tsc"),
        "--noEmit",
        "--strict",
        "--target",
        "ES2022",
        "--module",
        "NodeNext",
        "--moduleResolution",
        "NodeNext",
        "--lib",
        "ES2022",
        "--types",
        "node",
        "--typeRoots",
        dirname(dirname(pkgRequire.resolve("@types/node/package.json"))),
        join(directory, "esm.mts"),
        join(directory, "cjs.cts"),
      ],
      { cwd: directory, encoding: "utf8" },
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("stale approvals require an authoritative refresh before another decision", async (t) => {
  let posts = 0;
  const pending = result({
    status: "requires_action",
    approvals: [{ call_id: "call_1", name: "refund", arguments: "{}" }],
  });
  const { baseUrl } = await fixture(t, (req, res) => {
    if (req.method === "GET") return json(res, snapshot([saved(pending)], "requires_action"));
    posts++;
    return error(res, "approval_stale", 409);
  });
  const client = createNoriluClient(options(baseUrl));
  t.after(() => client.dispose());
  const thread = client.thread({ agentId, threadId: "thr_11111111-1111-1111-1111-111111111111" });
  await thread.refresh();
  await assert.rejects(thread.approveAll(), { code: "approval_stale" });
  assert.equal(thread.getSnapshot().status, "unconfirmed");
  await assert.rejects(thread.approveAll(), /Refresh/);
  assert.equal(posts, 1);
});

test("expiry rejection retries at most once and live revocation never remints a token", async (t) => {
  let minted = 0,
    expired = true;
  const { baseUrl, requests } = await fixture(t, (_req, res) => {
    if (expired) return error(res, "token_expired");
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.end(
      'event: error\ndata: {"error":{"code":"token_revoked","message":"Access revoked"}}\n\n',
    );
  });
  const client = createNoriluClient(
    options(baseUrl, { getToken: async () => "nrl_bt_" + ++minted }),
  );
  t.after(() => client.dispose());
  const thread = client.thread({ agentId, threadId: "thr_11111111-1111-1111-1111-111111111111" });
  await assert.rejects(thread.send("First"), { code: "token_expired" });
  assert.equal(requests.length, 2);
  assert.equal(minted, 2);
  expired = false;
  await assert.rejects(thread.send("Second"), { code: "token_revoked" });
  assert.equal(thread.getSnapshot().status, "error");
  await assert.rejects(thread.send("Third"), { code: "token_revoked" });
  assert.equal(minted, 2);
  assert.equal(requests.length, 3);
});

test("malformed JSON frames and missing terminal frames are uncertain, and waiting turns cannot be resubmitted", async (t) => {
  let recovery = "waiting";
  const { baseUrl } = await fixture(t, (req, res) => {
    if (req.path.includes("/operations/"))
      return json(res, {
        request_key: "malformed_key",
        kind: "message",
        turn_id: "turn_1",
        status: "failed",
      });
    if (req.method === "GET")
      return json(
        res,
        snapshot(
          [
            saved(result(), {
              id: "turn_1",
              session_id: "sess_private",
              status: "failed",
              result: null,
              error: {
                code: recovery === "waiting" ? "execution_waiting" : "turn_interrupted",
                message: "Waiting",
              },
            }),
          ],
          "failed",
          {
            session: {
              id: "sess_private",
              created_at: 1,
              status: "failed",
              recovery: { status: recovery, turn_id: "turn_1" },
            },
          },
        ),
      );
    {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      return res.end(
        'data: {"type":"output_ui.preview","value":{"format":"norilu.ui.v2","ui":"bad"},"response_index":0}\n\n',
      );
    }
  });
  const client = createNoriluClient(options(baseUrl));
  t.after(() => client.dispose());
  const thread = client.thread({ agentId, threadId: "thr_11111111-1111-1111-1111-111111111111" });
  await assert.rejects(thread.send("Invalid", { idempotencyKey: "malformed_key" }), {
    code: "invalid_response",
  });
  assert.equal(thread.getSnapshot().status, "unconfirmed");
  await thread.refresh();
  assert.equal(thread.getSnapshot().status, "waiting");
  await assert.rejects(thread.send("Duplicate"), /refresh/);
  recovery = "interrupted";
  await thread.refresh();
  assert.equal(thread.getSnapshot().status, "waiting");
  await assert.rejects(thread.send("Duplicate interrupted work"), /refresh/);
});

test("thread creation retries retain their identity and terminal tool results cannot hide a failure", async (t) => {
  const creationKeys = [];
  const { baseUrl } = await fixture(t, (req, res) => {
    if (req.path === "/threads") {
      creationKeys.push(req.body.idempotency_key);
      if (creationKeys.length === 1) return res.destroy();
      return json(res, snapshot(), 201);
    }
    return events(res, [
      begin,
      ...["started", "failed", "result"].map((phase, index) => ({
        type: "tool.activity",
        activity: activity(phase, 10 + index),
      })),
      { type: "turn.completed", turn: result() },
    ]);
  });
  const client = createNoriluClient(options(baseUrl));
  t.after(() => client.dispose());
  const thread = client.thread({ agentId });
  await assert.rejects(thread.send("Hello"));
  await thread.send("Hello");
  assert.equal(creationKeys.length, 2);
  assert.equal(creationKeys[0], creationKeys[1]);
  assert.equal(thread.getSnapshot().messages.at(-1).toolCalls[0].status, "failed");
});

test("revocation fences an already pending token refresh before any new request can dispatch", async (t) => {
  const oldReceived = Promise.withResolvers(),
    revokeOld = Promise.withResolvers(),
    refreshStarted = Promise.withResolvers(),
    refreshed = Promise.withResolvers();
  let minted = 0;
  const { baseUrl, requests } = await fixture(t, async (req, res) => {
    if (req.headers.authorization === "Bearer nrl_bt_old") {
      oldReceived.resolve();
      await revokeOld.promise;
      return error(res, "token_revoked");
    }
    return json(res, { data: [summary], next_cursor: null });
  });
  const client = createNoriluClient(
    options(baseUrl, {
      getToken: async () => {
        if (++minted === 1)
          return { token: "nrl_bt_old", expires_at: new Date(Date.now() + 10_000).toISOString() };
        refreshStarted.resolve();
        return refreshed.promise;
      },
    }),
  );
  t.after(() => client.dispose());
  const old = assert.rejects(client.threads.get("thr_11111111-1111-1111-1111-111111111111"), {
    code: "token_revoked",
  });
  await oldReceived.promise;
  const refresh = client.threads.list();
  await refreshStarted.promise;
  revokeOld.resolve();
  await old;
  refreshed.resolve({
    token: "nrl_bt_new",
    expires_at: new Date(Date.now() + 300_000).toISOString(),
  });
  await assert.rejects(refresh, { code: "token_revoked" });
  await assert.rejects(client.threads.list(), { code: "token_revoked" });
  assert.equal(requests.length, 1);
  assert.equal(minted, 2);
  assert.deepEqual(client.threads.getSnapshot().threads, []);
});

test("a response already buffered by an injected transport cannot restore a disposed list", async (t) => {
  const buffered = Promise.withResolvers(),
    release = Promise.withResolvers();
  const { baseUrl } = await fixture(t, (_req, res) =>
    json(res, { data: [summary], next_cursor: null }),
  );
  const client = createNoriluClient(
    options(baseUrl, {
      transport: async (...args) => {
        const response = await fetch(...args),
          read = response.json.bind(response);
        response.json = async () => {
          const value = await read();
          buffered.resolve();
          await release.promise;
          return value;
        };
        return response;
      },
    }),
  );
  const loading = client.threads.list();
  await buffered.promise;
  client.dispose();
  release.resolve();
  await assert.rejects(loading, { name: "AbortError" });
  assert.deepEqual(client.threads.getSnapshot().threads, []);
});

for (const kind of ["message", "approval"])
  test(
    kind + " lost before turn.started keeps its generated identity until a matching saved receipt",
    async (t) => {
      const finish = Promise.withResolvers(),
        finished = Promise.withResolvers();
      const pending = result({
        id: "turn_pending",
        status: "requires_action",
        approvals: [{ call_id: "call_1", name: "pay", arguments: '{"amount":1}' }],
      });
      let key,
        completed = false,
        missingReceipt = false,
        posts = 0,
        effects = 0;
      const initial = kind === "approval" ? [saved(pending)] : [];
      const { baseUrl } = await fixture(t, (req, res) => {
        if (req.path.includes("/operations/")) {
          assert.ok(req.path.includes("/" + key + "?kind=" + kind));
          if (missingReceipt) return error(res, "operation_not_found", 404);
          return json(res, {
            request_key: key,
            kind,
            turn_id: completed ? "turn_done" : null,
            status: completed ? "completed" : "unknown",
          });
        }
        if (req.method === "GET")
          return json(
            res,
            snapshot(
              completed
                ? [
                    ...initial,
                    saved(result({ id: "turn_done" }), {
                      input:
                        kind === "approval"
                          ? { type: "approval", decisions: [{ call_id: "call_1", approve: true }] }
                          : { type: "message", input: "Pay once" },
                    }),
                  ]
                : initial,
              completed ? "idle" : kind === "approval" ? "requires_action" : "idle",
            ),
          );
        posts++;
        key = req.body.idempotency_key;
        void finish.promise.then(() => {
          effects++;
          completed = true;
          finished.resolve();
        });
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        res.end();
      });
      const client = createNoriluClient(options(baseUrl));
      t.after(() => client.dispose());
      const thread = client.thread({ agentId, threadId: summary.id });
      if (kind === "approval") await thread.refresh();
      await assert.rejects(kind === "message" ? thread.send("Pay once") : thread.approveAll(), {
        code: "stream_interrupted",
      });
      assert.equal(thread.getSnapshot().pendingOperation.request_key, key);
      assert.equal(thread.getSnapshot().pendingOperation.kind, kind);
      await thread.refresh();
      assert.equal(thread.getSnapshot().status, "unconfirmed");
      await assert.rejects(
        kind === "message" ? thread.send("Pay again") : thread.approveAll(),
        /refresh/i,
      );
      missingReceipt = true;
      await thread.refresh();
      assert.equal(thread.getSnapshot().status, "unconfirmed");
      assert.equal(thread.getSnapshot().pendingOperation.request_key, key);
      assert.equal(posts, 1);
      assert.equal(effects, 0);
      missingReceipt = false;
      finish.resolve();
      await finished.promise;
      await thread.refresh();
      assert.equal(thread.getSnapshot().status, "idle");
      assert.equal(thread.getSnapshot().pendingOperation, null);
      assert.equal(posts, 1);
      assert.equal(effects, 1);
    },
  );

test("unknown external write remains blocked after a terminal failure and a saved failed receipt", async (t) => {
  let posts = 0,
    key;
  const failure = {
    code: "write_outcome_unknown",
    message: "Check the external write before continuing",
  };
  const { baseUrl } = await fixture(t, (req, res) => {
    if (req.path.includes("/operations/"))
      return json(res, { request_key: key, kind: "message", turn_id: "turn_1", status: "failed" });
    if (req.method === "GET")
      return json(
        res,
        snapshot([saved(result(), { status: "failed", result: null, error: failure })], "failed"),
      );
    posts++;
    key = req.body.idempotency_key;
    return events(res, [begin, { type: "turn.failed", turn_id: "turn_1", error: failure }]);
  });
  const client = createNoriluClient(options(baseUrl));
  t.after(() => client.dispose());
  const thread = client.thread({ agentId, threadId: summary.id });
  await thread.send("Pay once");
  assert.equal(thread.getSnapshot().status, "unconfirmed");
  assert.equal(thread.getSnapshot().pendingOperation.request_key, key);
  await assert.rejects(thread.send("Pay again"), /refresh/);
  await thread.refresh();
  assert.equal(thread.getSnapshot().status, "unconfirmed");
  assert.equal(thread.getSnapshot().pendingOperation.request_key, key);
  assert.equal(thread.getSnapshot().messages.at(-1).error.code, "write_outcome_unknown");
  await assert.rejects(thread.send("Pay again after refresh"), /refresh/);
  assert.equal(posts, 1);
});

test("approval queue lists same-space action metadata and resolves with a note and stable retry key", async (t) => {
  const pending = {
    thread_id: summary.id,
    turn_id: "turn_pending",
    space: summary.space,
    user: "consultant_1",
    agent_id: agentId,
    created_at: 1,
    approvals: [
      {
        call_id: "call_high",
        name: "payments.refund",
        arguments: '{"amount":100}',
        tier: "high",
        can_approve: true,
      },
    ],
  };
  const f = await fixture(t, (request, response) => {
    if (request.path.startsWith("/approvals")) return json(response, { data: [pending] });
    return json(
      response,
      result({ resolved_by: { actor: { id: "cfo_1" }, note: request.body.note } }),
    );
  });
  const client = createNoriluClient({ baseUrl: f.baseUrl, getToken: async () => "nrl_bt_scoped" });
  t.after(() => client.dispose());
  const page = await client.approvals.list({ tier: "finance high" });
  assert.deepEqual(page.data, [pending]);
  const resolved = await client.approvals.resolve(
    summary.id,
    pending.turn_id,
    [{ call_id: "call_high", approve: true }],
    { note: "Reviewed", idempotencyKey: "review-key-001" },
  );
  assert.equal(resolved.resolved_by.note, "Reviewed");
  assert.equal(f.requests[0].path, "/approvals?tier=finance%20high");
  assert.deepEqual(f.requests[1].body, {
    turn_id: "turn_pending",
    decisions: [{ call_id: "call_high", approve: true }],
    stream: false,
    idempotency_key: "review-key-001",
    note: "Reviewed",
  });
});

test("agents CRUD sends exact definitions and selects the created agent for a thread", async (t) => {
  const input = {
    name: "Customer helper",
    instructions: "Help with records",
    tools: ["records.read"],
    approvalRequiredTools: ["records.read"],
  };
  const agent = { ...input, id: agentId, version: 1, scope: "space" };
  const f = await fixture(t, async (req, res) => {
    if (req.path === "/agents" && req.method === "GET") return json(res, { data: [agent] });
    if (req.path === "/agents" && req.method === "POST") {
      assert.deepEqual(req.body, input);
      return json(res, agent, 201);
    }
    if (req.path === "/agents/" + agentId && req.method === "PATCH") {
      assert.deepEqual(req.body, { instructions: "Updated instructions" });
      return json(res, { ...agent, instructions: req.body.instructions, version: 2 });
    }
    if (req.path === "/threads") {
      assert.equal(req.body.agent_id, agentId);
      return json(res, snapshot(), 201);
    }
    assert.equal(req.path, "/agents/" + agentId);
    assert.equal(req.method, "DELETE");
    res.writeHead(204).end();
  });
  const client = createNoriluClient(options(f.baseUrl));
  t.after(() => client.dispose());
  assert.deepEqual(await client.agents.create(input), agent);
  assert.deepEqual(await client.agents.list(), { data: [agent] });
  assert.equal(
    (await client.agents.update(agentId, { instructions: "Updated instructions" })).version,
    2,
  );
  assert.equal((await client.threads.create({ agentId })).agent_id, agentId);
  await client.agents.delete(agentId);
});

test("agents draft posts a goal and current draft and validates the reviewable response", async (t) => {
  const draft = {
    name: "Records helper",
    instructions: "Read records",
    tools: ["records.read"],
    approvalRequiredTools: [],
  };
  const input = { goal: "Help me read records", current: { name: "Records helper" } };
  let malformed = false;
  const f = await fixture(t, async (req, res) => {
    assert.equal(req.path, "/agents/draft");
    assert.equal(req.method, "POST");
    assert.deepEqual(req.body, input);
    return json(res, malformed ? { ...draft, tools: [42] } : draft);
  });
  const client = createNoriluClient(options(f.baseUrl));
  t.after(() => client.dispose());
  assert.deepEqual(await client.agents.draft(input), draft);
  malformed = true;
  await assert.rejects(
    () => client.agents.draft(input),
    (cause) => cause.code === "invalid_response",
  );
});

test("agent responses are validated and policy errors retain their server code", async (t) => {
  const f = await fixture(t, async (req, res) => {
    if (req.method === "GET") return json(res, { data: [{ id: agentId }] });
    return error(res, "tool_forbidden", 403);
  });
  const client = createNoriluClient(options(f.baseUrl));
  t.after(() => client.dispose());
  await assert.rejects(
    () => client.agents.list(),
    (cause) => cause.code === "invalid_response",
  );
  await assert.rejects(
    () => client.agents.create({ name: "Helper", instructions: "Help" }),
    (cause) => cause.status === 403 && cause.code === "tool_forbidden",
  );
});
