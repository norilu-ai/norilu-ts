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
