import { createParser } from "eventsource-parser";
import { NoriluClientError, isRecord } from "./transport";
import type {
  ApprovalList,
  PendingApproval,
  ChatEvent,
  PendingToolCall,
  ToolActivity,
  TurnResult,
  ThreadSnapshot,
  ThreadSummary,
  SavedTurn,
  Json,
  GenerativeReply,
  Decision,
  Artifact,
  OperationReceipt,
} from "./contract";

const invalid = () =>
  new NoriluClientError(
    0,
    "invalid_response",
    "Norilu returned an invalid browser response. Refresh the thread to recover.",
  );
function isJson(value: unknown): value is Json {
  return (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value)) ||
    (Array.isArray(value)
      ? value.every(isJson)
      : isRecord(value) && Object.values(value).every(isJson))
  );
}
function isApproval(value: unknown): value is PendingToolCall {
  return (
    isRecord(value) &&
    typeof value.call_id === "string" &&
    typeof value.name === "string" &&
    (value.tier === undefined || typeof value.tier === "string") &&
    (value.can_approve === undefined || typeof value.can_approve === "boolean") &&
    (typeof value.arguments === "string" || value.arguments === null)
  );
}
function isPendingApproval(item: unknown): item is PendingApproval {
  return (
    isRecord(item) &&
    typeof item.thread_id === "string" &&
    typeof item.turn_id === "string" &&
    typeof item.space === "string" &&
    (item.user === null || typeof item.user === "string") &&
    typeof item.agent_id === "string" &&
    typeof item.created_at === "number" &&
    Array.isArray(item.approvals) &&
    item.approvals.length > 0 &&
    item.approvals.every(
      (call) =>
        isApproval(call) && typeof call.tier === "string" && typeof call.can_approve === "boolean",
    )
  );
}
export function readApprovalList(value: unknown): ApprovalList {
  if (!isRecord(value) || !Array.isArray(value.data) || !value.data.every(isPendingApproval))
    throw invalid();
  return { data: value.data };
}
export function readResult(value: unknown): TurnResult {
  if (!isResult(value)) throw invalid();
  return value;
}
function isActivity(value: unknown): value is ToolActivity {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.session_id === "string" &&
    typeof value.turn_id === "string" &&
    typeof value.tool_call_id === "string" &&
    typeof value.tool_name === "string" &&
    typeof value.created_at === "number" &&
    ["started", "returned", "result", "failed", "interrupted"].includes(String(value.phase)) &&
    value.detail === "" &&
    typeof value.truncated === "boolean" &&
    (value.kind === undefined || value.kind === "specialist") &&
    (value.response_index === undefined ||
      (typeof value.response_index === "number" &&
        Number.isInteger(value.response_index) &&
        value.response_index >= 0))
  );
}
export function isArtifact(value: unknown): value is Artifact {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.revision === "number" &&
    typeof value.title === "string" &&
    typeof value.session_id === "string" &&
    typeof value.turn_id === "string" &&
    typeof value.created_at === "number" &&
    typeof value.entrypoint === "string" &&
    (value.preview === null || typeof value.preview === "string") &&
    (value.purpose === undefined || value.purpose === "attachment") &&
    Array.isArray(value.files) &&
    value.files.every(
      (file) =>
        isRecord(file) &&
        typeof file.path === "string" &&
        typeof file.bytes === "number" &&
        typeof file.media_type === "string" &&
        typeof file.sha256 === "string",
    )
  );
}
function isResult(value: unknown): value is TurnResult {
  return (
    isRecord(value) &&
    typeof value.can_approve === "boolean" &&
    typeof value.id === "string" &&
    typeof value.session_id === "string" &&
    ["completed", "requires_action"].includes(String(value.status)) &&
    (value.output === null ||
      typeof value.output === "string" ||
      (isRecord(value.output) && isJson(value.output))) &&
    (value.artifacts === undefined ||
      (Array.isArray(value.artifacts) && value.artifacts.every(isArtifact))) &&
    Array.isArray(value.items) &&
    value.items.length === 0 &&
    isRecord(value.usage) &&
    Object.values(value.usage).every(isJson) &&
    Array.isArray(value.approvals) &&
    value.approvals.every(isApproval)
  );
}
export function isSummary(value: unknown): value is ThreadSummary {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.agent_id === "string" &&
    typeof value.space === "string" &&
    typeof value.user === "string" &&
    typeof value.version === "number" &&
    typeof value.created_at === "string"
  );
}
function isDecision(value: unknown): value is Decision {
  return isRecord(value) && typeof value.call_id === "string" && typeof value.approve === "boolean";
}
function isTurn(value: unknown): value is SavedTurn {
  if (!isRecord(value) || !isRecord(value.input)) return false;
  const input = value.input;
  const validInput =
    input.type === "message"
      ? typeof input.input === "string" &&
        (input.idempotency_key === undefined || typeof input.idempotency_key === "string") &&
        (input.file_ids === undefined ||
          (Array.isArray(input.file_ids) && input.file_ids.every((id) => typeof id === "string")))
      : input.type === "approval" &&
        Array.isArray(input.decisions) &&
        input.decisions.every(isDecision);
  return (
    validInput &&
    typeof value.id === "string" &&
    typeof value.session_id === "string" &&
    typeof value.created_at === "number" &&
    ["in_progress", "completed", "requires_action", "failed", "cancelled"].includes(
      String(value.status),
    ) &&
    (value.result === null || isResult(value.result)) &&
    Array.isArray(value.activity) &&
    value.activity.every(isActivity) &&
    (value.error === null ||
      (isRecord(value.error) &&
        typeof value.error.code === "string" &&
        typeof value.error.message === "string"))
  );
}
function isSnapshot(value: unknown): value is ThreadSnapshot {
  if (!isRecord(value)) return false;
  const { session, can_approve, artifacts, turns } = value;
  if (!isSummary(value) || !isRecord(session)) return false;
  const recovery = session.recovery;
  return (
    typeof can_approve === "boolean" &&
    (artifacts === undefined || (Array.isArray(artifacts) && artifacts.every(isArtifact))) &&
    typeof session.id === "string" &&
    typeof session.created_at === "number" &&
    ["idle", "in_progress", "requires_action", "failed", "cancelled"].includes(
      String(session.status),
    ) &&
    (recovery === undefined ||
      (isRecord(recovery) &&
        typeof recovery.turn_id === "string" &&
        ["interrupted", "waiting", "blocked"].includes(String(recovery.status)))) &&
    Array.isArray(turns) &&
    turns.every(isTurn)
  );
}
export function readSnapshot(value: unknown, agentId?: string, threadId?: string): ThreadSnapshot {
  if (
    !isSnapshot(value) ||
    (threadId && value.id !== threadId) ||
    (agentId && value.agent_id !== agentId)
  )
    throw invalid();
  return value;
}
function isUI(value: unknown): value is GenerativeReply {
  return (
    isRecord(value) &&
    value.format === "norilu.ui.v2" &&
    typeof value.ui === "string" &&
    typeof value.summary === "string" &&
    typeof value.design_system_id === "string" &&
    typeof value.design_system_version === "number" &&
    Number.isInteger(value.design_system_version) &&
    value.design_system_version > 0
  );
}
function readEvent(value: unknown): ChatEvent | null {
  if (!isRecord(value) || typeof value.type !== "string") throw invalid();
  switch (value.type) {
    case "turn.started":
      if (typeof value.turn_id === "string" && typeof value.session_id === "string")
        return { type: value.type, turn_id: value.turn_id, session_id: value.session_id };
      break;
    case "tool.activity":
      if (isActivity(value.activity)) return { type: value.type, activity: value.activity };
      break;
    case "output_text.delta":
      if (typeof value.delta === "string") return { type: value.type, delta: value.delta };
      break;
    case "output_json.delta":
      if (
        typeof value.delta === "string" &&
        typeof value.response_index === "number" &&
        Number.isInteger(value.response_index) &&
        value.response_index >= 0
      )
        return { type: value.type, delta: value.delta, response_index: value.response_index };
      break;
    case "output_ui.preview":
      if (
        isUI(value.value) &&
        typeof value.response_index === "number" &&
        Number.isInteger(value.response_index) &&
        value.response_index >= 0
      )
        return { type: value.type, value: value.value, response_index: value.response_index };
      break;
    case "turn.completed":
    case "turn.requires_action":
      if (
        isResult(value.turn) &&
        value.turn.status === (value.type === "turn.completed" ? "completed" : "requires_action")
      )
        return { type: value.type, turn: value.turn };
      break;
    case "turn.failed":
    case "turn.cancelled":
      if (
        typeof value.turn_id === "string" &&
        isRecord(value.error) &&
        typeof value.error.code === "string" &&
        typeof value.error.message === "string"
      )
        return {
          type: value.type,
          turn_id: value.turn_id,
          error: { code: value.error.code, message: value.error.message },
        };
      break;
    default:
      return null;
  }
  throw invalid();
}
export async function readStream(response: Response, onEvent: (event: ChatEvent) => void) {
  if (
    !response.body ||
    response.headers.get("content-type")?.split(";")[0].trim() !== "text/event-stream"
  )
    throw invalid();
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let terminal = false;
  const parser = createParser({
    maxBufferSize: 2 << 20,
    onError(error) {
      if (error.type === "max-buffer-size-exceeded") throw invalid();
    },
    onEvent({ data, event: name }) {
      if (terminal) return;
      let value: unknown;
      try {
        value = JSON.parse(data);
      } catch {
        throw invalid();
      }
      // Request-level SSE errors use an error envelope and no payload type field.
      if (name === "error" && isRecord(value)) {
        const error = isRecord(value.error) ? value.error : value;
        throw new NoriluClientError(
          0,
          typeof error.code === "string" ? error.code : "stream_error",
          typeof error.message === "string" ? error.message : "The stream failed.",
        );
      }
      const event = readEvent(value);
      if (!event) return;
      onEvent(event);
      terminal = [
        "turn.completed",
        "turn.requires_action",
        "turn.failed",
        "turn.cancelled",
      ].includes(event.type);
    },
  });
  try {
    while (!terminal) {
      const { value, done } = await reader.read();
      if (done) {
        parser.feed(decoder.decode());
        break;
      }
      parser.feed(decoder.decode(value, { stream: true }));
    }
    if (!terminal)
      throw new NoriluClientError(
        0,
        "stream_interrupted",
        "The reply is unconfirmed. Refresh the thread before sending again.",
      );
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export function readOperationReceipt(
  value: unknown,
  operation: OperationReceipt,
): OperationReceipt {
  if (
    !isOperationReceipt(value) ||
    value.request_key !== operation.request_key ||
    value.kind !== operation.kind ||
    (operation.turn_id !== null && value.turn_id !== null && value.turn_id !== operation.turn_id)
  )
    throw invalid();
  return value;
}
function isOperationReceipt(value: unknown): value is OperationReceipt {
  return (
    isRecord(value) &&
    typeof value.request_key === "string" &&
    (value.kind === "message" || value.kind === "approval") &&
    (value.turn_id === null || typeof value.turn_id === "string") &&
    ["unknown", "in_progress", "completed", "requires_action", "failed", "cancelled"].includes(
      String(value.status),
    )
  );
}
