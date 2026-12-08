import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { Norilu, NoriluError, createNoriluServer } from "../dist/esm/index.js";

const require = createRequire(import.meta.url);

const THREAD_ID = "thr_11111111-1111-4111-8111-111111111111";
const SPACE_ID = "cs_22222222-2222-4222-8222-222222222222";
const LINK_ID = "cl_33333333-3333-4333-8333-333333333333";
const API_KEY = "nrl_sk_test_secret_key_123456";

function sseResponse(events, headers = {}) {
  const body = events
    .map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
    .join("");
  return new Response(body, {
    status: 200,
    headers: { "content-type": "text/event-stream", ...headers },
  });
}

test("rejects missing keys, browser tokens, invalid baseUrl, and invalid thread IDs", async () => {
  assert.throws(
    () => new Norilu({ apiKey: "nrl_bt_browser_token" }),
    (error) => error instanceof NoriluError && error.code === "invalid_api_key",
  );
  assert.throws(
    () => new Norilu({ apiKey: API_KEY, baseUrl: "https://user:pass@app.norilu.com" }),
    (error) => error instanceof NoriluError && error.code === "invalid_base_url",
  );

  const norilu = createNoriluServer({ apiKey: API_KEY, fetch: async () => new Response() });
  await assert.rejects(
    () => norilu.threads.get("../etc/passwd", { space: "org_1" }),
    (error) => error instanceof NoriluError && error.code === "invalid_thread_id",
  );
});

test("runs.start sends exact workspace payload with auto-generated idempotency_key", async () => {
  const calls = [];
  const norilu = new Norilu({
    apiKey: API_KEY,
    baseUrl: "https://api.example.test",
    fetch: async (url, init) => {
      calls.push({ url, init, body: JSON.parse(String(init.body)) });
      return Response.json({
        thread_id: THREAD_ID,
        id: "turn_1",
        session_id: "sess_1",
        status: "completed",
        output: "Refund drafted.",
        approvals: [],
        items: [],
        usage: { requests: 1, input_tokens: 12, output_tokens: 8, total_tokens: 20 },
      });
    },
  });

  const run = await norilu.runs.start("def_billing", {
    space: "org_acme",
    user: "usr_42",
    input: "Refund invoice #1042",
    autoCreateSpace: true,
  });

  assert.equal(run.thread_id, THREAD_ID);
  assert.equal(run.status, "completed");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.example.test/api/v1/runs");
  assert.equal(calls[0].init.headers.get("authorization"), "Bearer " + API_KEY);
  assert.equal(calls[0].body.agent_id, "def_billing");
  assert.equal(calls[0].body.space, "org_acme");
  assert.equal(calls[0].body.user, "usr_42");
  assert.equal(calls[0].body.stream, false);
  assert.equal(calls[0].body.auto_create_space, true);
  assert.match(calls[0].body.idempotency_key, /^[0-9a-f-]{36}$/);
});

test("runs.stream parses SSE events and exposes x-norilu-thread-id header", async () => {
  const norilu = new Norilu({
    apiKey: API_KEY,
    baseUrl: "https://api.example.test",
    fetch: async () =>
      sseResponse(
        [
          { type: "turn.started", turn_id: "turn_stream", session_id: "sess_1" },
          { type: "output_text.delta", delta: "Hello " },
          { type: "output_text.delta", delta: "Lyno" },
          {
            type: "turn.completed",
            turn: {
              id: "turn_stream",
              session_id: "sess_1",
              status: "completed",
              output: "Hello Lyno",
              approvals: [],
              items: [],
              usage: { requests: 1, input_tokens: 5, output_tokens: 4, total_tokens: 9 },
            },
          },
        ],
        { "x-norilu-thread-id": THREAD_ID },
      ),
  });

  const stream = await norilu.runs.stream("def_billing", {
    space: "org_acme",
    user: "usr_42",
    input: "Say hello",
  });
  assert.equal(stream.threadId, THREAD_ID);

  const received = [];
  for await (const event of stream) received.push(event);
  assert.deepEqual(
    received.map((event) => event.type),
    ["turn.started", "output_text.delta", "output_text.delta", "turn.completed"],
  );
  assert.equal(
    received
      .filter((event) => event.type === "output_text.delta")
      .map((event) => event.delta)
      .join(""),
    "Hello Lyno",
  );
});

test("runs.resume resolves a single pending approval automatically and fails closed when ambiguous", async () => {
  let pendingCalls = [{ call_id: "call_refund_1", name: "stripe.refund", arguments: "{}" }];
  const posted = [];
  const norilu = new Norilu({
    apiKey: API_KEY,
    baseUrl: "https://api.example.test",
    fetch: async (url, init) => {
      if (init.method === "GET") {
        return Response.json({
          id: THREAD_ID,
          space: "org_acme",
          user: "usr_42",
          agent_id: "def_billing",
          version: 1,
          created_at: "2026-11-26T00:00:00.000Z",
          session: { id: "sess_1", object: "agent.session", created_at: 1, status: "idle" },
          turns: [
            {
              id: "turn_pending",
              session_id: "sess_1",
              created_at: 1,
              status: "requires_action",
              input: { type: "message", input: "Refund" },
              error: null,
              activity: [],
              result: {
                id: "turn_pending",
                session_id: "sess_1",
                status: "requires_action",
                output: null,
                approvals: pendingCalls,
                items: [],
                usage: { requests: 1, input_tokens: 10, output_tokens: 5, total_tokens: 15 },
              },
            },
          ],
        });
      }
      const body = JSON.parse(String(init.body));
      posted.push({ url, body });
      return Response.json({
        thread_id: THREAD_ID,
        id: "turn_pending",
        session_id: "sess_1",
        status: "completed",
        output: "Approved and refunded.",
        approvals: [],
        items: [],
        usage: { requests: 2, input_tokens: 20, output_tokens: 10, total_tokens: 30 },
      });
    },
  });

  const resumed = await norilu.runs.resume(THREAD_ID, {
    space: "org_acme",
    user: "usr_42",
    approved: true,
  });
  assert.equal(resumed.status, "completed");
  assert.deepEqual(posted[0].body, {
    space: "org_acme",
    user: "usr_42",
    turn_id: "turn_pending",
    decisions: [{ call_id: "call_refund_1", approve: true }],
    stream: false,
  });

  pendingCalls = [
    { call_id: "call_1", name: "a", arguments: "{}" },
    { call_id: "call_2", name: "b", arguments: "{}" },
  ];
  await assert.rejects(
    () => norilu.runs.resume(THREAD_ID, { space: "org_acme", user: "usr_42", approved: true }),
    (error) => error instanceof NoriluError && error.code === "ambiguous_approval",
  );
});

test("tokens.create returns both camelCase and wire-compatible expires_at, and tokens.revoke supports tokenId or scope", async () => {
  const requests = [];
  const norilu = new Norilu({
    apiKey: API_KEY,
    baseUrl: "https://api.example.test",
    fetch: async (url, init) => {
      const body = JSON.parse(String(init.body));
      requests.push({ url, body });
      if (url.endsWith("/tokens"))
        return Response.json(
          {
            token: "nrl_bt_scoped_token",
            token_id: "bt_11111111-1111-4111-8111-111111111111",
            expires_at: "2026-11-26T09:30:00.000Z",
            scope: {
              space: "org_acme",
              user: "usr_42",
              agent_id: "def_billing",
              permissions: ["run", "approve"],
            },
          },
          { status: 201 },
        );
      return Response.json({ revoked: true });
    },
  });

  const issued = await norilu.tokens.create({
    space: "org_acme",
    user: "usr_42",
    agent: "def_billing",
    permissions: ["run", "approve"],
    allowedOrigins: ["https://app.lyno-app.com"],
    ttlSeconds: 300,
  });

  assert.equal(issued.token, "nrl_bt_scoped_token");
  assert.equal(issued.tokenId, "bt_11111111-1111-4111-8111-111111111111");
  assert.equal(issued.expiresAt, "2026-11-26T09:30:00.000Z");
  assert.equal(issued.expires_at, "2026-11-26T09:30:00.000Z");
  assert.deepEqual(requests[0].body.allowed_origins, ["https://app.lyno-app.com"]);

  await norilu.tokens.revoke({ tokenId: issued.tokenId });
  assert.deepEqual(requests[1].body, { token_id: issued.tokenId });

  await norilu.tokens.revoke({ space: "org_acme", user: "usr_42" });
  assert.deepEqual(requests[2].body, { space: "org_acme", user: "usr_42" });
});

test("maps API errors and Retry-After headers into NoriluError", async () => {
  const norilu = new Norilu({
    apiKey: API_KEY,
    baseUrl: "https://api.example.test",
    fetch: async (url) => {
      assert.equal(
        url,
        `https://api.example.test/api/v1/threads?space=org_acme&after=${THREAD_ID}`,
      );
      return new Response(
        JSON.stringify({ error: { code: "rate_limited", message: "Too many requests." } }),
        { status: 429, headers: { "content-type": "application/json", "retry-after": "15" } },
      );
    },
  });

  await assert.rejects(
    () => norilu.threads.list({ space: "org_acme", cursor: THREAD_ID }),
    (error) =>
      error instanceof NoriluError &&
      error.status === 429 &&
      error.code === "rate_limited" &&
      error.retryAfterSeconds === 15,
  );
});

test("supports threads.create, runs.send, runs.cancel, and dual CJS entrypoints", async () => {
  const cjs = require("../dist/cjs/index.js");
  assert.equal(typeof cjs.Norilu, "function");
  assert.equal(typeof cjs.createNoriluServer, "function");

  const calls = [];
  const norilu = new cjs.Norilu({
    apiKey: API_KEY,
    baseUrl: "https://api.example.test",
    fetch: async (url, init) => {
      calls.push({
        url,
        method: init.method,
        body: init.body ? JSON.parse(String(init.body)) : null,
      });
      if (url.endsWith("/threads"))
        return Response.json(
          {
            id: THREAD_ID,
            space: "org_acme",
            user: "usr_42",
            agent_id: "def_billing",
            version: 1,
            created_at: "2026-11-26T00:00:00.000Z",
            session: { id: "sess_1", object: "agent.session", created_at: 1, status: "idle" },
            turns: [],
          },
          { status: 201 },
        );
      if (url.endsWith("/messages"))
        return Response.json({
          thread_id: THREAD_ID,
          id: "turn_2",
          session_id: "sess_1",
          status: "completed",
          output: "Follow-up sent.",
          approvals: [],
          items: [],
          usage: { requests: 1, input_tokens: 4, output_tokens: 3, total_tokens: 7 },
        });
      return new Response(null, { status: 204 });
    },
  });

  const created = await norilu.threads.create("def_billing", { space: "org_acme", user: "usr_42" });
  assert.equal(created.id, THREAD_ID);

  const reply = await norilu.runs.send(THREAD_ID, {
    space: "org_acme",
    user: "usr_42",
    input: "Follow up on invoice #1042",
  });
  assert.equal(reply.output, "Follow-up sent.");

  await norilu.runs.cancel(THREAD_ID, { space: "org_acme", user: "usr_42" });
  assert.deepEqual(
    calls.map((c) => `${c.method} ${c.url}`),
    [
      "POST https://api.example.test/api/v1/threads",
      `POST https://api.example.test/api/v1/threads/${THREAD_ID}/messages`,
      `POST https://api.example.test/api/v1/threads/${THREAD_ID}/cancel`,
    ],
  );
});

test("connectLinks.create and connectLinks.revoke validate IDs and match the wire contract", async () => {
  const calls = [];
  const norilu = new Norilu({
    apiKey: API_KEY,
    baseUrl: "https://api.example.test",
    fetch: async (url, init) => {
      calls.push({
        url,
        method: init.method,
        body: init.body ? JSON.parse(String(init.body)) : undefined,
      });
      if (init.method === "POST")
        return Response.json(
          {
            id: LINK_ID,
            url: "https://api.example.test/connect/signed.jwt.token",
            expiresAt: "2026-11-26T10:00:00.000Z",
          },
          { status: 201 },
        );
      return Response.json({ revoked: true });
    },
  });

  await assert.rejects(
    () =>
      norilu.connectLinks.create("org_acme", {
        provider: "gmail",
        returnUrl: "https://customer.example/done",
      }),
    (error) => error instanceof NoriluError && error.code === "invalid_customer_space_id",
  );
  await assert.rejects(
    () => norilu.connectLinks.revoke(SPACE_ID, "../other"),
    (error) => error instanceof NoriluError && error.code === "invalid_connect_link_id",
  );
  assert.equal(calls.length, 0);

  const basic = await norilu.connectLinks.create(SPACE_ID, {
    provider: "google-analytics",
    returnUrl: "https://customer.example/done",
  });
  assert.equal(basic.id, LINK_ID);
  assert.equal(basic.url, "https://api.example.test/connect/signed.jwt.token");
  assert.equal(basic.expiresAt, "2026-11-26T10:00:00.000Z");
  assert.deepEqual(calls[0], {
    url: `https://api.example.test/api/v1/customer-spaces/${SPACE_ID}/connect-links`,
    method: "POST",
    body: {
      provider: "google-analytics",
      returnUrl: "https://customer.example/done",
    },
  });

  await norilu.connectLinks.create(SPACE_ID, {
    provider: "gmail",
    level: "read-draft",
    returnUrl: "https://customer.example/done",
  });
  assert.deepEqual(calls[1].body, {
    provider: "gmail",
    level: "read-draft",
    returnUrl: "https://customer.example/done",
  });

  const revoked = await norilu.connectLinks.revoke(SPACE_ID, LINK_ID);
  assert.deepEqual(revoked, { revoked: true });
  assert.deepEqual(calls[2], {
    url: `https://api.example.test/api/v1/customer-spaces/${SPACE_ID}/connect-links/${LINK_ID}`,
    method: "DELETE",
    body: undefined,
  });
});

test("scoped token creation, queue filtering, and both resume modes carry authority and audit fields", async () => {
  const calls = [];
  const actor = { id: "cfo_1", role: "space_admin", email: "cfo@acme.com" };
  const norilu = new Norilu({
    apiKey: API_KEY,
    baseUrl: "https://api.example.test",
    fetch: async (url, init) => {
      calls.push({ url: String(url), body: init.body ? JSON.parse(init.body) : null });
      if (String(url).endsWith("/tokens"))
        return Response.json({
          token: "nrl_bt_test",
          token_id: "bt_test",
          expires_at: "2026-11-26T12:00:00Z",
          scope: {},
        });
      if (String(url).includes("/approvals?")) return Response.json({ data: [] });
      if (init.headers.get("accept") === "text/event-stream") return sseResponse([]);
      return Response.json({ status: "completed", resolved_by: { actor, note: "Reviewed" } });
    },
  });
  await norilu.tokens.create({
    space: "org_a",
    user: "cfo_1",
    agent: "def_billing",
    permissions: ["approve"],
    approvalTiers: ["low", "high"],
    approvalTools: ["payments.refund"],
    actor,
  });
  assert.deepEqual(calls[0].body.approval_tiers, ["low", "high"]);
  assert.deepEqual(calls[0].body.approval_tools, ["payments.refund"]);
  assert.deepEqual(calls[0].body.actor, actor);
  assert.deepEqual(
    await norilu.approvals.list({ space: "org_a", tier: "finance high", user: "requester" }),
    { data: [] },
  );
  const query = new URL(calls[1].url).searchParams;
  assert.deepEqual(Object.fromEntries(query), {
    space: "org_a",
    tier: "finance high",
    user: "requester",
  });
  const options = {
    space: "org_a",
    turnId: "turn_1",
    decisions: [{ callId: "call_1", approve: true }],
    actor,
    note: "Reviewed",
  };
  const result = await norilu.runs.resume(THREAD_ID, options);
  assert.deepEqual(result.resolved_by, { actor, note: "Reviewed" });
  for await (const _event of await norilu.runs.streamResume(THREAD_ID, options)) {
    /* empty SSE fixture */
  }
  for (const call of calls.slice(2)) {
    assert.deepEqual(call.body.actor, actor);
    assert.equal(call.body.note, "Reviewed");
    assert.deepEqual(call.body.decisions, [{ call_id: "call_1", approve: true }]);
  }
});

test("build tokens omit the bound agent and preserve server-enforced build policy", async () => {
  let requests = 0;
  const buildPolicy = { maxAgents: 3, allowedTools: ["records.read"] };
  const server = new Norilu({
    apiKey: API_KEY,
    fetch: async (_url, init) => {
      requests++;
      const body = JSON.parse(String(init.body));
      assert.deepEqual(body, {
        space: "org_a",
        user: "u1",
        permissions: ["build", "run"],
        build_policy: buildPolicy,
        allowed_origins: ["https://customer.example"],
      });
      return Response.json(
        {
          token: "nrl_bt_builder",
          token_id: "bt_builder",
          expires_at: "2026-12-01T10:00:00.000Z",
          scope: {
            space: "org_a",
            user: "u1",
            agent_id: null,
            permissions: body.permissions,
            build_policy: buildPolicy,
          },
        },
        { status: 201 },
      );
    },
  });
  const token = await server.tokens.create({
    space: "org_a",
    user: "u1",
    permissions: ["build", "run"],
    buildPolicy,
    allowedOrigins: ["https://customer.example"],
  });
  assert.equal(token.scope.agent_id, null);
  assert.deepEqual(token.scope.build_policy, buildPolicy);
  await assert.rejects(
    () => server.tokens.create({ space: "org_a", user: "u1", permissions: ["run"] }),
    (cause) => cause.code === "agent_required",
  );
  assert.equal(requests, 1);
});
