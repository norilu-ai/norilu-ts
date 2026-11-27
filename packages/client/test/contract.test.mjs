import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Validator } from "@cfworker/json-schema";
import { summary, snapshot, result, saved, activity, artifact, ui } from "./fixture.mjs";
const contract = JSON.parse(
  await readFile(new URL("../browser-v1.openapi.json", import.meta.url), "utf8"),
);
function validate(schema, value) {
  return new Validator({ ...schema, components: contract.components }, "2020-12").validate(value);
}
const component = (name) => ({ $ref: "#/components/schemas/" + name });
test("HTTP fixture payloads match the canonical browser OpenAPI, including every SSE event", () => {
  const pending = result({
    status: "requires_action",
    can_approve: false,
    approvals: [
      { call_id: "call_1", name: "write", arguments: null, tier: "high", can_approve: false },
    ],
  });
  const cases = [
    [
      "EmbedThreadSnapshot",
      snapshot([saved(pending)], "requires_action", { can_approve: false, artifacts: [artifact] }),
    ],
    ["EmbedThreadPage", { data: [summary], next_cursor: null }],
    ["EmbedTurnResult", result()],
    ["Output", artifact],
    [
      "EmbedMessage",
      { input: "Hello", stream: true, file_ids: [artifact.id], idempotency_key: "message_1" },
    ],
    [
      "EmbedDecision",
      {
        turn_id: "turn_1",
        decisions: [{ call_id: "call_1", approve: false }],
        stream: true,
        idempotency_key: "decision_1",
      },
    ],
    ["EmbedIssue", { turn_id: "turn_1", reason: "Wrong invoice", idempotency_key: "issue_001" }],
    ...[
      { type: "turn.started", turn_id: "turn_1", session_id: "sess_private" },
      { type: "tool.activity", activity: activity("started", 1) },
      { type: "output_text.delta", delta: "Hello" },
      { type: "output_json.delta", delta: '{"value":1}', response_index: 0 },
      { type: "output_ui.preview", value: ui, response_index: 0 },
      { type: "turn.requires_action", turn: pending },
      { type: "turn.completed", turn: result() },
      {
        type: "turn.failed",
        turn_id: "turn_1",
        error: { code: "execution_waiting", message: "Waiting" },
      },
      {
        type: "turn.cancelled",
        turn_id: "turn_1",
        error: { code: "turn_cancelled", message: "Cancelled" },
      },
    ].map((value) => ["EmbedEvent", value]),
  ];
  for (const [name, value] of cases) {
    const checked = validate(component(name), value);
    assert.equal(checked.valid, true, name + ": " + JSON.stringify(checked.errors));
  }
});
test("browser contract excludes private prompts, raw tool details/items and caller-chosen identity", () => {
  const privateSession = snapshot();
  privateSession.session.agent = { instructions: "private" };
  for (const [name, value] of [
    ["EmbedThreadSnapshot", privateSession],
    [
      "EmbedEvent",
      { type: "tool.activity", activity: activity("started", 1, { detail: "private arguments" }) },
    ],
    ["EmbedTurnResult", result({ items: [{ type: "private_runtime_item" }] })],
  ])
    assert.equal(validate(component(name), value).valid, false, name);
  const create =
    contract.paths["/api/embed/v1/threads"].post.requestBody.content["application/json"].schema;
  assert.equal(
    validate(create, {
      idempotency_key: "thread_001",
      space: "foreign",
      agent_id: "foreign",
      user: "foreign",
    }).valid,
    false,
  );
});

test("canonical error control frames include the actual AgentApiError envelope", () => {
  const frame = {
    event: "error",
    data: JSON.stringify({ error: { code: "token_revoked", message: "Access revoked" } }),
  };
  const frameSchema = contract.components.schemas.EmbedStreamFrame;
  assert.equal(validate(component("EmbedStreamFrame"), frame).valid, true);
  assert.equal(
    validate(frameSchema.properties.data.contentSchema, JSON.parse(frame.data)).valid,
    true,
  );
});
