import type { components } from "./contract.js";

export type ChatEvent = components["schemas"]["ChatEvent"];
export type ChatStep = components["schemas"]["Step"];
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

function uniqueToolCalls(calls: ToolCall[]): boolean {
  return new Set(calls.map(({ toolCallId }) => toolCallId)).size === calls.length;
}

function isStep(value: unknown): value is ChatStep {
  return (
    isRecord(value) &&
    isNonemptyString(value.id) &&
    (value.text === undefined || isNonemptyString(value.text)) &&
    Array.isArray(value.toolCalls) &&
    value.toolCalls.every(isToolCall)
  );
}

function isSteps(value: unknown): value is ChatStep[] {
  return (
    Array.isArray(value) &&
    value.every(isStep) &&
    new Set(value.map(({ id }) => id)).size === value.length &&
    uniqueToolCalls(value.flatMap(({ toolCalls }) => toolCalls))
  );
}

function projectStep({ id, text, toolCalls }: ChatStep): ChatStep {
  return { id, ...(text === undefined ? {} : { text }), toolCalls: toolCalls.map(projectToolCall) };
}

function isTurn(value: unknown): value is Turn {
  return (
    isRecord(value) &&
    isNonemptyString(value.id) &&
    turnStatuses.has(value.status) &&
    (typeof value.output === "string" || value.output === null) &&
    (value.input === undefined || typeof value.input === "string") &&
    (value.steps === undefined || isSteps(value.steps)) &&
    (value.toolCalls === undefined ||
      (Array.isArray(value.toolCalls) &&
        value.toolCalls.every(isToolCall) &&
        uniqueToolCalls(value.toolCalls)))
  );
}

function projectTurn({ id, status, output, input, toolCalls, steps }: Turn): Turn {
  return {
    id,
    status,
    output,
    ...(input === undefined ? {} : { input }),
    ...(toolCalls === undefined ? {} : { toolCalls: toolCalls.map(projectToolCall) }),
    ...(steps === undefined ? {} : { steps: steps.map(projectStep) }),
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
      case "step":
        if (isNonemptyString(value.stepId) && isNonemptyString(value.text)) {
          return { type: "step", stepId: value.stepId, text: value.text };
        }
        break;
      case "tool":
        if (isToolCall(value.toolCall) && (value.stepId === undefined || isNonemptyString(value.stepId))) {
          return {
            type: "tool",
            toolCall: projectToolCall(value.toolCall),
            ...(value.stepId === undefined ? {} : { stepId: value.stepId }),
          };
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
