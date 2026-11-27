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
const { createRoot } = await import("react-dom/client");
const {
  ToolStep,
  ArtifactCard,
  InterruptButton,
  ConnectButton,
  ThreadList,
  useThreads,
  AgentDrawer,
} = await import("../dist/esm/index.js");
const { summary, snapshot, artifact, result } = await import("../../client/test/fixture.mjs");
const dom = new JSDOM("<!doctype html><html><head></head><body></body></html>", {
  url: "https://customer.test",
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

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
