import type { components } from "./contract.js";

export type ChatEvent = components["schemas"]["ChatEvent"];
export type ChatUpdate = Exclude<ChatEvent, { type: "result" | "unconfirmed" }>;
export type Conversation = components["schemas"]["Conversation"];
export type Message = components["schemas"]["Message"];
export type ToolCall = components["schemas"]["ToolCall"];
export type Turn = components["schemas"]["Turn"];

const turnStatuses: ReadonlySet<unknown> = new Set<Turn["status"]>([
  "in_progress",
  "waiting",
  "completed",
  "requires_action",
  "failed",
  "cancelled",
]);
const conversationStatuses: ReadonlySet<unknown> = new Set<Conversation["status"]>([
  "idle",
  "in_progress",
  "waiting",
  "requires_action",
  "failed",
  "cancelled",
]);
const toolStatuses: ReadonlySet<unknown> = new Set<ToolCall["status"]>([
  "running",
  "completed",
  "failed",
  "interrupted",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonemptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isToolCall(value: unknown): value is ToolCall {
  return (
    isRecord(value) &&
    isNonemptyString(value.toolCallId) &&
    isNonemptyString(value.toolName) &&
    toolStatuses.has(value.status) &&
    (value.args === undefined || isRecord(value.args))
  );
}

function projectToolCall({ toolCallId, toolName, status, args, result }: ToolCall): ToolCall {
  return {
    toolCallId,
    toolName,
    status,
    ...(args === undefined ? {} : { args }),
    ...(result === undefined ? {} : { result }),
  };
}

function isTurn(value: unknown): value is Turn {
  return (
    isRecord(value) &&
    isNonemptyString(value.id) &&
    turnStatuses.has(value.status) &&
    (typeof value.output === "string" || value.output === null) &&
    (value.input === undefined || typeof value.input === "string") &&
    (value.toolCalls === undefined ||
      (Array.isArray(value.toolCalls) &&
        value.toolCalls.every(isToolCall) &&
        new Set(value.toolCalls.map((tool) => tool.toolCallId)).size === value.toolCalls.length))
  );
}

function projectTurn({ id, status, output, input, toolCalls }: Turn): Turn {
  return {
    id,
    status,
    output,
    ...(input === undefined ? {} : { input }),
    ...(toolCalls === undefined ? {} : { toolCalls: toolCalls.map(projectToolCall) }),
  };
}

export function decodeConversation(value: unknown, id: string): Conversation {
  if (
    !isRecord(value) ||
    value.id !== id ||
    !conversationStatuses.has(value.status) ||
    !Array.isArray(value.turns) ||
    !value.turns.every(isTurn)
  ) {
    throw new Error("Invalid conversation snapshot");
  }
  return { id, status: value.status as Conversation["status"], turns: value.turns.map(projectTurn) };
}

/** Unknown event types may be added to the protocol independently of the client. */
export function decodeChatEvent(value: unknown): ChatEvent | undefined {
  if (isRecord(value) && isNonemptyString(value.type)) {
    switch (value.type) {
      case "progress":
      case "unconfirmed":
        return { type: value.type };
      case "text":
        if (typeof value.delta === "string") return { type: "text", delta: value.delta };
        break;
      case "tool":
        if (isToolCall(value.toolCall)) {
          return { type: "tool", toolCall: projectToolCall(value.toolCall) };
        }
        break;
      case "result":
        if (isTurn(value.turn) && value.turn.status !== "in_progress") {
          return { type: "result", turn: projectTurn(value.turn) };
        }
        break;
      default:
        return undefined;
    }
  }
  throw new Error("Invalid chat event");
}
