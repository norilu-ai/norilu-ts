import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  AgentThread,
  ApprovalCard,
  ApprovalQueue,
  usePendingApprovals,
  NoriluClientError,
  NoriluProvider,
} from "../dist/esm/index.js";

const require = createRequire(import.meta.url);

const getToken = async () => "nrl_bt_test_scoped_token";

const baseState = {
  threadId: "thr_11111111-1111-4111-8111-111111111111",
  pendingOperation: null,
  status: "idle",
  messages: [],
  activeStream: null,
  pendingApproval: null,
  connectorRequired: null,
  error: null,
};

test("NoriluProvider emits --norilu-* CSS variables and mode without FOUC", () => {
  const html = renderToStaticMarkup(
    createElement(
      NoriluProvider,
      {
        getToken,
        colorScheme: "dark",
        theme: {
          mode: "dark",
          colors: { accent: "#2563eb" },
          radius: { md: 12 },
        },
      },
      createElement(AgentThread, { agentId: "def_cra_assistant", stateOverride: baseState }),
    ),
  );

  assert.match(html, /class="nrl-root"/);
  assert.match(html, /data-norilu-mode="dark"/);
  assert.match(html, /--norilu-accent:#2563eb/);
  assert.match(html, /--norilu-radius-md:12px/);
  assert.match(html, /Start a conversation\./);
});

test("AgentThread renders messages, tool calls, inline approval card, artifacts, and XSS-escapes untrusted text", () => {
  const state = {
    ...baseState,
    status: "requires_action",
    messages: [
      {
        id: "m1",
        turnId: "turn_1",
        role: "user",
        text: "Send the client follow-up",
      },
      {
        id: "m2",
        turnId: "turn_1",
        role: "assistant",
        text: 'Draft ready <img src=x onerror="alert(1)">',
        toolCalls: [
          {
            callId: "call_1",
            tool: "cra.verify",
            label: "cra.verify",
            status: "completed",
            durationMs: 42,
          },
        ],
        artifacts: [
          {
            id: "out_11111111-1111-4111-8111-111111111111",
            revision: 1,
            title: "March CRA summary.pdf",
            session_id: "sess_1",
            turn_id: "turn_1",
            created_at: 1,
            entrypoint: "summary.pdf",
            preview: null,
            files: [],
          },
        ],
      },
    ],
    pendingApproval: {
      turnId: "turn_1",
      canApprove: true,
      calls: [
        {
          call_id: "call_email_1",
          name: "gmail.messages.send",
          arguments: JSON.stringify({ to: "billing@client.fr", subject: "CRA March" }),
        },
      ],
    },
    connectorRequired: { provider: "gmail", reason: "Connect Gmail to send follow-ups." },
    error: new NoriluClientError(503, "upstream", "Temporary outage"),
  };

  const html = renderToStaticMarkup(
    createElement(
      NoriluProvider,
      { getToken },
      createElement(AgentThread, {
        agentId: "def_cra_assistant",
        allowFeedback: true,
        stateOverride: state,
      }),
    ),
  );

  assert.match(html, /cra\.verify/);
  assert.match(html, /42ms/);
  assert.match(html, /Approval required/);
  assert.match(html, /gmail\.messages\.send/);
  assert.match(html, /billing@client\.fr/);
  assert.match(html, />Approve</);
  assert.match(html, />Deny</);
  assert.match(html, /March CRA summary\.pdf/);
  assert.match(html, /Report issue/);
  assert.match(html, /Connection required \(gmail\)/);
  assert.match(html, /Temporary outage/);
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x onerror=/);
});

test("AgentThread supports custom slot components and CJS entrypoint", () => {
  const cjs = require("../dist/cjs/index.js");
  assert.equal(typeof cjs.NoriluProvider, "function");
  assert.equal(typeof cjs.AgentThread, "function");
  assert.equal(typeof cjs.useAgentThread, "function");
  for (const name of [
    "ToolStep",
    "ArtifactCard",
    "InterruptButton",
    "ConnectButton",
    "ThreadList",
    "useThreads",
    "AgentDrawer",
    "useSpaceAgents",
    "AgentBuilder",
    "AgentWorkspace",
  ])
    assert.equal(typeof cjs[name], "function", `${name} must be available to CommonJS consumers`);

  const CustomApproval = ({ calls }) =>
    createElement("div", { "data-slot": "custom-approval" }, `Approve ${calls.length} call`);

  const html = renderToStaticMarkup(
    createElement(
      NoriluProvider,
      { getToken },
      createElement(AgentThread, {
        agentId: "def_cra_assistant",
        components: { ApprovalCard: CustomApproval },
        stateOverride: {
          ...baseState,
          status: "requires_action",
          pendingApproval: {
            turnId: "turn_1",
            canApprove: true,
            calls: [{ call_id: "call_1", name: "crm.update", arguments: "{}" }],
          },
        },
      }),
    ),
  );

  assert.match(html, /data-slot="custom-approval"/);
  assert.match(html, /Approve 1 call/);
});

test('NoriluProvider supports theme="space" with initialSpaceTheme for zero-FOUC SSR', () => {
  const html = renderToStaticMarkup(
    createElement(
      NoriluProvider,
      {
        getToken,
        theme: "space",
        colorScheme: "light",
        initialSpaceTheme: {
          colors: { accent: "#0f766e" },
          radius: { lg: 18 },
        },
      },
      createElement(AgentThread, { agentId: "def_cra_assistant", stateOverride: baseState }),
    ),
  );

  assert.match(html, /--norilu-accent:#0f766e/);
  assert.match(html, /--norilu-radius-lg:18px/);
});

test("blocked approvals show a non-interactive reviewer status, including mixed-authority batches", () => {
  const calls = [
    {
      call_id: "call_high",
      name: "payments.refund",
      arguments: null,
      tier: "high",
      can_approve: false,
    },
  ];
  for (const canApprove of [false, true]) {
    const html = renderToStaticMarkup(
      createElement(ApprovalCard, {
        turnId: "turn_1",
        calls,
        canApprove,
        busy: false,
        onApproveAll: async () => {
          throw new Error("must not be called");
        },
        onDenyAll: async () => {
          throw new Error("must not be called");
        },
      }),
    );
    assert.match(html, /Requires approval from an authorized reviewer/);
    assert.match(html, /high tier/);
    assert.doesNotMatch(html, /<button/);
    assert.doesNotMatch(html, /<pre/);
  }
});

test("ApprovalQueue and headless hook render a themed, unbranded loading state during SSR", () => {
  let state;
  function Headless() {
    state = usePendingApprovals({ tier: "high" });
    return null;
  }
  const html = renderToStaticMarkup(
    createElement(
      NoriluProvider,
      {
        getToken,
        theme: { colors: { accent: "#2563eb" } },
      },
      createElement(ApprovalQueue, { tier: "high" }),
      createElement(Headless),
    ),
  );
  assert.match(html, /aria-label="Pending approvals"/);
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /Loading approvals/);
  assert.match(html, /--norilu-accent:#2563eb/);
  assert.doesNotMatch(html, /Powered by|>Approve<|>Deny</);
  assert.equal(state.loading, true);
  assert.deepEqual(state.approvals, []);
  assert.equal(typeof state.refresh, "function");
  assert.equal(typeof state.resolve, "function");
  const cjs = require("../dist/cjs/index.js");
  assert.equal(typeof cjs.ApprovalQueue, "function");
  assert.equal(typeof cjs.usePendingApprovals, "function");
});

// DOM interaction tests exercise the real client transport, not mocked hook results.
const { JSDOM } = await import("jsdom");
const { act } = await import("react");
const {
  ToolStep,
  ArtifactCard,
  InterruptButton,
  ConnectButton,
  ThreadList,
  useThreads,
  AgentDrawer,
  useSpaceAgents,
  AgentBuilder,
  AgentWorkspace,
} = await import("../dist/esm/index.js");
const { summary, snapshot, artifact, result } = await import("../../client/test/fixture.mjs");
const dom = new JSDOM("<!doctype html><html><head></head><body></body></html>", {
  url: "https://customer.test",
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = await import("react-dom/client");

async function renderDom(t, children, props = {}) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const render = async (nextProps = props) => {
    await act(async () =>
      root.render(createElement(NoriluProvider, { getToken, ...nextProps }, children)),
    );
  };
  await render();
  t.after(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return { container, render };
}
async function click(element) {
  assert.ok(element, "Expected an interactive element");
  await act(async () => {
    element.click();
  });
}
function button(container, label) {
  return [...container.querySelectorAll("button")].find((element) => element.textContent === label);
}

test("standalone tool primitives describe every lifecycle and escape tool labels", () => {
  for (const [status, label] of Object.entries({
    running: "Running",
    completed: "Done",
    failed: "Failed",
    requires_action: "Needs approval",
    interrupted: "Stopped",
  })) {
    const html = renderToStaticMarkup(
      createElement(ToolStep, {
        step: { callId: "c1", tool: "lookup", label: "<lookup>", status, durationMs: 12 },
      }),
    );
    assert.ok(html.includes(label));
    assert.match(html, /&lt;lookup&gt;/);
    assert.match(html, /12ms/);
  }
});

test("ArtifactCard uses the scoped download callback and exposes failures for retry", async (t) => {
  let requested;
  let fail = true;
  const { container } = await renderDom(
    t,
    createElement(ArtifactCard, {
      artifact,
      onDownload: async (id) => {
        requested = id;
        if (fail) throw new Error("Download unavailable");
      },
    }),
  );
  await click(button(container, "Download"));
  assert.equal(requested, artifact.id);
  assert.equal(container.querySelector('[role="alert"]').textContent, "Download unavailable");
  fail = false;
  await click(button(container, "Download"));
  assert.equal(container.querySelector('[role="alert"]'), null);
});

test("InterruptButton waits for cancel and handles rejection without losing the stop control", async (t) => {
  let reject;
  let calls = 0;
  const { container } = await renderDom(
    t,
    createElement(InterruptButton, {
      cancel: () => {
        calls++;
        return new Promise((_, no) => {
          reject = no;
        });
      },
    }),
  );
  await click(button(container, "Stop"));
  assert.equal(button(container, "Stopping…").disabled, true);
  await click(button(container, "Stopping…"));
  assert.equal(calls, 1);
  await act(async () => reject(new Error("Try stopping again")));
  assert.equal(container.querySelector('[role="alert"]').textContent, "Try stopping again");
  assert.equal(button(container, "Stop").disabled, false);
});

test("ConnectButton opens an isolated HTTPS popup, rejects unsafe URLs and reports blocked popups", async (t) => {
  const opened = [];
  const popup = {
    opener: window,
    location: { replace: (url) => opened.push(url) },
    close() {
      opened.push("closed");
    },
  };
  window.open = () => popup;
  const { container } = await renderDom(
    t,
    createElement(ConnectButton, {
      provider: "Gmail",
      getConnectUrl: async () => ({ url: "https://app.norilu.test/connect/capability" }),
    }),
  );
  await click(button(container, "Connect Gmail"));
  assert.equal(popup.opener, null);
  assert.deepEqual(opened, ["https://app.norilu.test/connect/capability"]);
  for (const url of [
    "javascript:alert(1)",
    "http://app.norilu.test/connect/x",
    "https://user:secret@app.norilu.test/connect/x",
    "/connect/x",
  ]) {
    const view = await renderDom(t, createElement(ConnectButton, { provider: "Unsafe", url }));
    await click(button(view.container, "Connect Unsafe"));
    assert.ok(view.container.querySelector('[role="alert"]'));
    assert.equal(opened.at(-1), "closed");
  }
  window.open = () => null;
  await click(button(container, "Connect Gmail"));
  assert.match(container.textContent, /Allow popups/);
});

test("ConnectButton connected and pending states prevent launching", async (t) => {
  window.open = () => {
    throw new Error("must not open");
  };
  for (const state of [{ connected: true }, { pending: true }]) {
    const { container } = await renderDom(
      t,
      createElement(ConnectButton, {
        provider: "CRM",
        url: "https://app.norilu.test/connect/x",
        ...state,
      }),
    );
    assert.equal(container.querySelector("button").disabled, true);
  }
});

test("ThreadList lists, paginates, opens, creates and deletes through the browser API", async (t) => {
  const requests = [];
  const second = { ...summary, id: "thr_22222222-2222-2222-2222-222222222222" };
  const created = { ...snapshot(), id: "thr_33333333-3333-3333-3333-333333333333" };
  let selected;
  const transport = async (url, init) => {
    const path = new URL(url).pathname;
    requests.push({ url, ...init });
    assert.equal(init.headers.get("authorization"), "Bearer nrl_bt_test_scoped_token");
    if (init.method === "DELETE") return new Response(null, { status: 204 });
    if (init.method === "POST") return Response.json(created);
    if (path.endsWith("/" + summary.id)) return Response.json(snapshot());
    return Response.json({
      data: new URL(url).search ? [second] : [summary],
      next_cursor: new URL(url).search ? null : "page 2",
    });
  };
  let hook;
  function Probe() {
    hook = useThreads();
    return null;
  }
  const { container } = await renderDom(
    t,
    [
      createElement(ThreadList, {
        key: "list",
        agentId: summary.agent_id,
        selectedThreadId: summary.id,
        onSelect: (value) => {
          selected = value;
        },
      }),
      createElement(Probe, { key: "probe" }),
    ],
    { getToken, transport },
  );
  assert.equal(hook.threads.length, 1);
  await click(button(container, "Load more"));
  assert.ok(requests.some(({ url }) => url.endsWith("?after=page%202")));
  assert.equal(hook.threads.length, 2);
  await click(button(container, `Conversation ${summary.id.slice(4, 12)}`));
  assert.equal(selected.id, summary.id);
  assert.equal(
    container.querySelector('[aria-current="true"]').textContent,
    `Conversation ${summary.id.slice(4, 12)}`,
  );
  await click(button(container, "New conversation"));
  assert.equal(selected.id, created.id);
  assert.ok(hook.threads.some(({ id }) => id === created.id));
  await click(container.querySelector(`[aria-label="Delete conversation ${summary.id}"]`));
  assert.equal(selected, null);
  assert.ok(!hook.threads.some(({ id }) => id === summary.id));
});

test("useThreads reports failures and discards old tenant results", async (t) => {
  let finish;
  let current;
  function Probe() {
    current = useThreads();
    return null;
  }
  const transport = (url, init) =>
    init.headers.get("authorization").endsWith("old")
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : Promise.resolve(Response.json({ data: [], next_cursor: null }));
  const view = await renderDom(t, createElement(Probe), {
    getToken: async () => "nrl_bt_old",
    scopeKey: "old",
    transport,
  });
  assert.equal(current.loading, true);
  await view.render({ getToken, scopeKey: "new", transport });
  await act(async () => finish(Response.json({ data: [summary], next_cursor: null })));
  assert.deepEqual(current.threads, []);
  await view.render({
    getToken,
    scopeKey: "failed",
    transport: async () =>
      Response.json(
        { error: { code: "upstream", message: "Refresh conversations" } },
        { status: 503 },
      ),
  });
  assert.equal(current.error.message, "Refresh conversations");
  assert.equal(current.loading, false);
});

test("AgentDrawer restores focus, keeps conversation mounted, and shares live approvals with its badge", async (t) => {
  const pending = {
    thread_id: summary.id,
    turn_id: "turn_pending",
    space: summary.space,
    user: summary.user,
    agent_id: summary.agent_id,
    created_at: 1,
    approvals: [
      { call_id: "call_1", name: "send_email", arguments: "{}", tier: "low", can_approve: true },
    ],
  };
  let data = [pending];
  const transport = async (url, init) => {
    if (init.method === "POST") {
      data = [];
      return Response.json(result());
    }
    return Response.json({ data });
  };
  const { container } = await renderDom(
    t,
    createElement(AgentDrawer, { agentId: summary.agent_id, approvals: true }),
    { getToken, transport },
  );
  assert.equal(container.querySelector('[role="status"]').textContent, "1");
  const launcher = container.querySelector('[aria-expanded="false"]');
  await click(launcher);
  assert.equal(document.activeElement.textContent, "Close");
  const composer = container.querySelector("textarea");
  await click(button(container, "Approvals (1)"));
  await click(button(container, "Approve"));
  assert.equal(container.querySelector('[aria-label="0 pending approvals"]').textContent, "0");
  await act(async () =>
    container
      .querySelector('[role="dialog"]')
      .dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  assert.equal(document.activeElement, launcher);
  assert.equal(container.querySelector('[role="dialog"]').hidden, true);
  await click(launcher);
  assert.equal(container.querySelector("textarea"), composer);
  data = [pending];
  await act(async () => window.dispatchEvent(new window.Event("focus")));
  assert.equal(container.querySelector('[aria-label="1 pending approvals"]').textContent, "1");
});

test("InterruptButton composes with useAgentThread.cancel and sends an authenticated cancellation", async (t) => {
  const { useAgentThread } = await import("../dist/esm/index.js");
  const requests = [];
  function StopThread() {
    const thread = useAgentThread({
      agentId: summary.agent_id,
      threadId: summary.id,
      autoRefresh: false,
    });
    return createElement(InterruptButton, { cancel: thread.cancel });
  }
  const { container } = await renderDom(t, createElement(StopThread), {
    getToken,
    transport: async (url, init) => {
      requests.push({ url, ...init });
      return url.endsWith("/cancel")
        ? Response.json({ cancelled: true })
        : Response.json(snapshot());
    },
  });
  await click(button(container, "Stop"));
  const cancellation = requests.find(({ url }) => url.endsWith(`/threads/${summary.id}/cancel`));
  assert.ok(cancellation);
  assert.equal(cancellation.method, "POST");
  assert.equal(cancellation.headers.get("authorization"), "Bearer nrl_bt_test_scoped_token");
  assert.equal(button(container, "Stop").disabled, false);
  assert.equal(container.querySelector('[role="alert"]'), null);
});

test("ConnectButton waits for the backend link and closes its popup when minting fails", async (t) => {
  let reject;
  let closed = false;
  window.open = () => ({
    opener: window,
    close() {
      closed = true;
    },
    location: {
      replace() {
        throw new Error("must not navigate");
      },
    },
  });
  const { container } = await renderDom(
    t,
    createElement(ConnectButton, {
      provider: "CRM",
      getConnectUrl: () =>
        new Promise((_, fail) => {
          reject = fail;
        }),
    }),
  );
  await click(button(container, "Connect CRM"));
  assert.equal(button(container, "Connecting CRM…").disabled, true);
  await act(async () => reject(new Error("Sign in before connecting")));
  assert.equal(closed, true);
  assert.equal(container.querySelector('[role="alert"]').textContent, "Sign in before connecting");
  assert.equal(button(container, "Connect CRM").disabled, false);
});

test("ThreadList keeps the selected thread when deletion fails", async (t) => {
  const selections = [];
  const { container } = await renderDom(
    t,
    createElement(ThreadList, {
      agentId: summary.agent_id,
      selectedThreadId: summary.id,
      onSelect: (value) => selections.push(value),
    }),
    {
      getToken,
      transport: async (_, init) =>
        init.method === "DELETE"
          ? Response.json(
              { error: { code: "unavailable", message: "Try deleting again" } },
              { status: 503 },
            )
          : Response.json({ data: [summary], next_cursor: null }),
    },
  );
  await click(container.querySelector(`[aria-label="Delete conversation ${summary.id}"]`));
  assert.deepEqual(selections, []);
  assert.ok(container.querySelector('[aria-current="true"]'));
  assert.equal(container.querySelector('[role="alert"]').textContent, "Try deleting again");
  assert.equal(button(container, "Delete").disabled, false);
});

const operatorAgent = {
  id: "def_operator",
  name: "Operator assistant",
  instructions: "Help customers.",
  scope: "workspace",
  version: 1,
  tools: [],
  approvalRequiredTools: [],
};
const spaceAgent = {
  ...operatorAgent,
  id: "def_customer",
  name: "Customer assistant",
  scope: "space",
};
const agentInput = {
  name: "Records helper",
  description: "Find customer records",
  instructions: "Find records and ask before sending.",
  tools: ["records.read"],
  approvalRequiredTools: ["records.read"],
};
const createdAgent = { ...agentInput, id: "def_created", version: 1, scope: "space" };

async function fill(element, value) {
  assert.ok(element, "Expected a form field");
  await act(async () => {
    const prototype =
      element.tagName === "TEXTAREA"
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value").set.call(element, value);
    element.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
}
async function submit(form) {
  await act(async () =>
    form.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true })),
  );
}

test("useSpaceAgents shares successful CRUD results and preserves state and API errors on rejected mutations", async (t) => {
  let hook;
  let observer;
  let failure;
  const requests = [];
  function Probe() {
    hook = useSpaceAgents();
    return null;
  }
  function Observer() {
    observer = useSpaceAgents();
    return null;
  }
  await renderDom(
    t,
    [createElement(Probe, { key: "hook" }), createElement(Observer, { key: "observer" })],
    {
      getToken,
      transport: async (url, init) => {
        requests.push({ url, ...init });
        assert.equal(init.headers.get("authorization"), "Bearer nrl_bt_test_scoped_token");
        if (failure) return Response.json({ error: failure.error }, { status: failure.status });
        if (init.method === "POST") return Response.json(createdAgent, { status: 201 });
        if (init.method === "PATCH")
          return Response.json({ ...spaceAgent, ...JSON.parse(init.body), version: 2 });
        if (init.method === "DELETE") return new Response(null, { status: 204 });
        return Response.json({ data: [operatorAgent, spaceAgent] });
      },
    },
  );
  assert.deepEqual(hook.agents, [operatorAgent, spaceAgent]);
  assert.equal(requests.length, 1, "Consumers share one initial load");
  await act(async () => assert.deepEqual(await hook.create(agentInput), createdAgent));
  assert.deepEqual(observer.agents, [operatorAgent, spaceAgent, createdAgent]);
  await act(async () => hook.update(spaceAgent.id, { instructions: "Updated instructions" }));
  assert.equal(hook.agents[1].instructions, "Updated instructions");
  assert.equal(observer.agents[1].version, 2);
  const before = hook.agents;
  for (const [status, code, message, operation] of [
    [403, "permission_denied", "Build permission required", () => hook.create(agentInput)],
    [409, "agent_limit_reached", "Agent quota reached", () => hook.create(agentInput)],
    [
      400,
      "secret_detected",
      "Remove the secret from instructions",
      () => hook.update(spaceAgent.id, { instructions: "secret" }),
    ],
    [403, "permission_denied", "Cannot delete this agent", () => hook.remove(spaceAgent.id)],
  ]) {
    failure = { status, error: { code, message } };
    await act(async () =>
      assert.rejects(operation, (error) => error.status === status && error.code === code),
    );
    assert.equal(hook.error.message, message);
    assert.equal(hook.agents, before);
    assert.equal(hook.saving, false);
  }
  failure = undefined;
  await act(async () => hook.remove(spaceAgent.id));
  assert.deepEqual(observer.agents, [operatorAgent, createdAgent]);
  assert.equal(hook.error, null);
  assert.ok(
    requests.some(
      ({ url, method }) => url.endsWith("/agents/" + spaceAgent.id) && method === "DELETE",
    ),
  );
});

test("useSpaceAgents prevents stale refreshes from undoing a save and discards reads and writes across scopes", async (t) => {
  let hook;
  let finishList;
  let finishSave;
  let holdList = false;
  let holdSave = false;
  function Probe() {
    hook = useSpaceAgents();
    return null;
  }
  const transport = async (url, init) => {
    if (init.headers.get("authorization").endsWith("new"))
      return Response.json({ data: [spaceAgent] });
    if (init.method === "POST") {
      if (holdSave)
        return new Promise((resolve) => {
          finishSave = resolve;
        });
      return Response.json(createdAgent);
    }
    if (holdList)
      return new Promise((resolve) => {
        finishList = resolve;
      });
    return Response.json({ data: [operatorAgent] });
  };
  const view = await renderDom(t, createElement(Probe), { getToken, scopeKey: "old", transport });
  holdList = true;
  let refresh;
  await act(async () => {
    refresh = hook.refresh();
  });
  assert.equal(hook.loading, true);
  await act(async () => hook.create(agentInput));
  await act(async () => {
    finishList(Response.json({ data: [operatorAgent] }));
    await refresh;
  });
  assert.deepEqual(hook.agents, [operatorAgent, createdAgent]);
  holdSave = true;
  let mutation;
  await act(async () => {
    mutation = hook.create(agentInput).catch((error) => error);
  });
  const old = hook;
  assert.equal(hook.saving, true);
  await view.render({ getToken: async () => "nrl_bt_new", scopeKey: "new", transport });
  assert.deepEqual(hook.agents, [spaceAgent]);
  assert.equal(hook.saving, false);
  await act(async () => {
    finishSave(Response.json(createdAgent));
    await mutation;
  });
  assert.equal((await mutation).name, "AbortError");
  await assert.rejects(() => old.remove(spaceAgent.id), /no longer active/);
  assert.deepEqual(hook.agents, [spaceAgent]);
  assert.equal(hook.error, null);
  holdList = true;
  await view.render({ getToken, scopeKey: "pending", transport });
  assert.deepEqual(hook.agents, []);
  assert.equal(hook.loading, true);
  await view.render({ getToken: async () => "nrl_bt_new", scopeKey: "last", transport });
  await act(async () => finishList(Response.json({ data: [operatorAgent] })));
  assert.deepEqual(hook.agents, [spaceAgent]);
});

test("AgentWorkspace creates and immediately selects an agent for a real conversation, then edits and deletes it", async (t) => {
  const requests = [];
  const view = await renderDom(
    t,
    createElement(AgentWorkspace, {
      allowCreate: true,
      defaultAgentId: spaceAgent.id,
      allowFeedback: true,
      availableTools: [{ name: "records.read", label: "Read records" }],
    }),
    {
      getToken,
      transport: async (url, init) => {
        requests.push({ url, ...init });
        if (url.endsWith("/agents") && init.method === "POST") {
          assert.deepEqual(JSON.parse(init.body), agentInput);
          return Response.json(createdAgent, { status: 201 });
        }
        if (init.method === "PATCH")
          return Response.json({ ...createdAgent, ...JSON.parse(init.body), version: 2 });
        if (init.method === "DELETE") return new Response(null, { status: 204 });
        if (url.endsWith("/threads"))
          return Response.json(snapshot([], "idle", { agent_id: createdAgent.id }));
        if (url.endsWith("/messages"))
          return new Response(
            [
              { type: "turn.started", turn_id: "turn_1", session_id: "sess_private" },
              { type: "turn.completed", turn: result() },
            ]
              .map((event) => `data: ${JSON.stringify(event)}\n\n`)
              .join(""),
            { headers: { "content-type": "text/event-stream" } },
          );
        return Response.json({ data: [operatorAgent, spaceAgent] });
      },
    },
  );
  const { container } = view;
  assert.match(container.querySelector('[aria-current="true"]').textContent, /Customer assistant/);
  assert.equal(container.querySelector('[aria-label="Edit Operator assistant"]'), null);
  assert.equal(container.querySelector('[aria-label="Delete Operator assistant"]'), null);
  assert.ok(container.querySelector('[aria-label="Edit Customer assistant"]'));
  await click(button(container, "+ New agent"));
  await fill(container.querySelector('[name="name"]'), agentInput.name);
  await fill(container.querySelector('[name="description"]'), agentInput.description);
  await fill(container.querySelector('[name="instructions"]'), agentInput.instructions);
  assert.equal(container.querySelector('[aria-label="Require approval for Read records"]'), null);
  await click(container.querySelector('input[type="checkbox"]'));
  await click(container.querySelector('[aria-label="Require approval for Read records"]'));
  await submit(container.querySelector("form"));
  assert.equal(container.querySelector(".nrl-agent-list").children.length, 3);
  assert.match(container.querySelector('[aria-current="true"]').textContent, /Records helper/);
  assert.equal(container.querySelector(".nrl-builder"), null);
  assert.ok(container.querySelector(".nrl-thread"));
  await fill(container.querySelector('[aria-label="Message"]'), "Find my records");
  await submit(container.querySelector(".nrl-composer"));
  assert.equal(
    JSON.parse(requests.find(({ url }) => url.endsWith("/threads")).body).agent_id,
    createdAgent.id,
  );
  assert.match(container.querySelector(".nrl-messages").textContent, /Saved reply/);
  assert.ok(button(container, "Report issue"));
  await click(container.querySelector('[aria-label="Edit Records helper"]'));
  assert.equal(container.querySelector('[name="name"]').value, agentInput.name);
  assert.equal(
    container.querySelector('[aria-label="Require approval for Read records"]').checked,
    true,
  );
  await fill(container.querySelector('[name="name"]'), "Updated helper");
  await submit(container.querySelector("form"));
  assert.match(container.querySelector('[aria-current="true"]').textContent, /Updated helper/);
  await click(container.querySelector('[aria-label="Delete Updated helper"]'));
  assert.equal(container.querySelector(".nrl-agent-list").children.length, 2);
  assert.ok(container.querySelector('[aria-current="true"]'));
});

test("AgentBuilder drafts a goal for review, retries inline errors and creates only on submit", async (t) => {
  let finish;
  let saved;
  let fail = true;
  const drafts = [];
  let creates = 0;
  const { container } = await renderDom(
    t,
    createElement(AgentBuilder, {
      availableTools: [{ name: "records.read", label: "Read records" }],
      onSaved: (agent) => {
        saved = agent;
      },
    }),
    {
      getToken,
      transport: async (url, init) => {
        if (!init.method || init.method === "GET") return Response.json({ data: [] });
        if (url.endsWith("/agents/draft")) {
          drafts.push(JSON.parse(init.body));
          if (fail)
            return Response.json(
              { error: { code: "draft_failed", message: "Please try again" } },
              { status: 502 },
            );
          return new Promise((resolve) => {
            finish = resolve;
          });
        }
        creates++;
        assert.deepEqual(JSON.parse(init.body), agentInput);
        return Response.json(createdAgent, { status: 201 });
      },
    },
  );
  assert.equal(button(container, "Draft agent").disabled, true);
  await fill(
    container.querySelector('[name="goal"]'),
    "Find customer records and ask before sending",
  );
  await click(button(container, "Draft agent"));
  assert.equal(container.querySelector('[role="alert"]').textContent, "Please try again");
  fail = false;
  await click(button(container, "Draft agent"));
  assert.equal(button(container, "Drafting…").disabled, true);
  assert.equal(container.querySelector(".nrl-builder-fields").disabled, true);
  await submit(container.querySelector("form"));
  assert.equal(creates, 0);
  await act(async () => finish(Response.json(agentInput)));
  assert.equal(container.querySelector('[role="alert"]'), null);
  for (const field of ["name", "description", "instructions"])
    assert.equal(container.querySelector(`[name="${field}"]`).value, agentInput[field]);
  assert.equal(container.querySelector('input[type="checkbox"]').checked, true);
  assert.equal(
    container.querySelector('[aria-label="Require approval for Read records"]').checked,
    true,
  );
  assert.equal(drafts[0].goal, "Find customer records and ask before sending");
  assert.equal(drafts[0].current, undefined);
  assert.equal(creates, 0);
  await submit(container.querySelector("form"));
  assert.equal(creates, 1);
  assert.deepEqual(saved, createdAgent);
});

test("AgentBuilder and useSpaceAgents discard an old scope's slow draft", async (t) => {
  let finish;
  let hook;
  function Probe() {
    hook = useSpaceAgents();
    return createElement(AgentBuilder);
  }
  const transport = async (url) =>
    url.endsWith("/agents/draft")
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : Response.json({ data: [] });
  const { container, render } = await renderDom(t, createElement(Probe), {
    getToken,
    scopeKey: "org_a",
    transport,
  });
  await fill(container.querySelector('[name="goal"]'), "Draft for Org A");
  await click(button(container, "Draft agent"));
  const oldDraft = finish;
  await render({ getToken, scopeKey: "org_b", transport });
  await fill(container.querySelector('[name="name"]'), "Org B unsaved form");
  await act(async () => oldDraft(Response.json(agentInput)));
  assert.equal(container.querySelector('[name="name"]').value, "Org B unsaved form");
  assert.equal(container.querySelector('[name="instructions"]').value, "");
  assert.equal(container.querySelector('[role="alert"]'), null);
  let pending;
  await act(async () => {
    pending = hook.draft({ goal: "Another draft for Org B" });
  });
  // Attach before switching so the expected rejection cannot become unhandled.
  const rejected = assert.rejects(pending, /no longer active|disposed|aborted/i);
  await render({ getToken, scopeKey: "org_c", transport });
  await act(async () => finish(Response.json(agentInput)));
  await rejected;
  assert.equal(container.querySelector('[name="name"]').value, "");
});

test("AgentBuilder keeps the draft on failure, disables submission while saving and preserves tools when editing without a picker", async (t) => {
  let finish;
  let saved;
  const requests = [];
  const { container } = await renderDom(
    t,
    createElement(AgentBuilder, {
      agent: createdAgent,
      onSaved: (agent) => {
        saved = agent;
      },
    }),
    {
      getToken,
      transport: async (url, init) => {
        if (init.method === "GET") return Response.json({ data: [createdAgent] });
        requests.push(JSON.parse(init.body));
        return new Promise((resolve) => {
          finish = resolve;
        });
      },
    },
  );
  assert.equal(container.querySelector('input[type="checkbox"]'), null);
  assert.equal(container.querySelector('[name="name"]').maxLength, 64);
  assert.equal(container.querySelector('[name="description"]').maxLength, 200);
  await submit(container.querySelector("form"));
  assert.equal(container.querySelector("fieldset").disabled, true);
  assert.equal(container.querySelector("form").getAttribute("aria-busy"), "true");
  await submit(container.querySelector("form"));
  assert.equal(requests.length, 1);
  await act(async () =>
    finish(
      Response.json(
        { error: { code: "tool_forbidden", message: "Read records is not allowed" } },
        { status: 400 },
      ),
    ),
  );
  assert.equal(
    container.querySelector('[role="alert"]').textContent,
    "Read records is not allowed",
  );
  assert.equal(container.querySelector('[name="instructions"]').value, agentInput.instructions);
  assert.equal(saved, undefined);
  await submit(container.querySelector("form"));
  await act(async () => finish(Response.json({ ...createdAgent, version: 2 })));
  assert.equal(saved.version, 2);
  assert.deepEqual(requests[1].tools, agentInput.tools);
  assert.deepEqual(requests[1].approvalRequiredTools, agentInput.approvalRequiredTools);
  assert.equal(container.querySelector('[role="alert"]'), null);
});

test("AgentWorkspace resets drafts, selection and conversation on scope switch and retains agents when deletion fails", async (t) => {
  let failDelete = true;
  const transport = async (url, init) => {
    if (init.method === "DELETE")
      return failDelete
        ? Response.json(
            { error: { code: "forbidden", message: "Build permission required" } },
            { status: 403 },
          )
        : new Response(null, { status: 204 });
    return Response.json({
      data: init.headers.get("authorization").endsWith("new") ? [] : [operatorAgent, spaceAgent],
    });
  };
  const { container, render } = await renderDom(
    t,
    createElement(AgentWorkspace, { allowCreate: true, defaultAgentId: spaceAgent.id }),
    { getToken, scopeKey: "old", transport },
  );
  await click(container.querySelector('[aria-label="Delete Customer assistant"]'));
  assert.equal(container.querySelector(".nrl-agent-list").children.length, 2);
  assert.match(container.querySelector('[aria-current="true"]').textContent, /Customer assistant/);
  assert.match(container.querySelector('[role="alert"]').textContent, /Build permission required/);
  await click(button(container, "+ New agent"));
  await fill(container.querySelector('[name="instructions"]'), "Private customer instructions");
  await render({ getToken: async () => "nrl_bt_new", scopeKey: "new", transport });
  assert.equal(container.querySelector(".nrl-builder"), null);
  assert.equal(container.querySelector(".nrl-thread"), null);
  assert.equal(container.querySelector(".nrl-agent-list").children.length, 0);
  assert.doesNotMatch(
    container.textContent,
    /Customer assistant|Private customer instructions|Build permission required/,
  );
  assert.match(container.textContent, /Create an agent/);
  await render({ getToken, scopeKey: "again", transport });
  failDelete = false;
  await click(container.querySelector('[aria-label="Delete Customer assistant"]'));
  assert.match(container.querySelector('[aria-current="true"]').textContent, /Operator assistant/);
});

test("AgentWorkspace read-only mode has no management actions and shares its approvals badge with decisions", async (t) => {
  const pending = {
    thread_id: summary.id,
    turn_id: "turn_pending",
    space: summary.space,
    user: summary.user,
    agent_id: summary.agent_id,
    created_at: 1,
    approvals: [
      { call_id: "call_1", name: "send_email", arguments: "{}", tier: "low", can_approve: true },
    ],
  };
  let approvals = [pending];
  const { container } = await renderDom(t, createElement(AgentWorkspace, { approvals: true }), {
    getToken,
    transport: async (url, init) => {
      if (init.method === "POST") {
        approvals = [];
        return Response.json(result());
      }
      return Response.json({
        data: url.endsWith("/agents") ? [operatorAgent, spaceAgent] : approvals,
      });
    },
  });
  assert.equal(button(container, "+ New agent"), undefined);
  assert.equal(container.querySelector('[aria-label="Edit Customer assistant"]'), null);
  assert.equal(container.querySelector('[aria-label="Delete Customer assistant"]'), null);
  await click(button(container, "Pending approvals (1)"));
  await click(button(container, "Approve"));
  assert.ok(button(container, "Pending approvals (0)"));
  assert.match(container.textContent, /No actions are waiting/);
});

test("useSpaceAgents reconciles the full list when creation finishes before the initial load", async (t) => {
  let hook;
  let finishInitial;
  let reads = 0;
  function Probe() {
    hook = useSpaceAgents();
    return null;
  }
  await renderDom(t, createElement(Probe), {
    getToken,
    transport: async (_, init) => {
      if (init.method === "POST") return Response.json(createdAgent);
      if (++reads === 1)
        return new Promise((resolve) => {
          finishInitial = resolve;
        });
      return Response.json({ data: [operatorAgent, createdAgent] });
    },
  });
  assert.equal(hook.loading, true);
  await act(async () => hook.create(agentInput));
  await act(async () => finishInitial(Response.json({ data: [operatorAgent] })));
  assert.deepEqual(hook.agents, [operatorAgent, createdAgent]);
  assert.equal(hook.loading, false);
});
