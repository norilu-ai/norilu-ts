import { createConversationStore, type ConversationStore } from "@norilu/core";
import { createHTTPTransport, type HTTPTransportOptions } from "./http.js";

export { OutcomeUnknownError } from "@norilu/core";
export type { ChatMessage, ConversationState, ConversationStore } from "@norilu/core";
export type { ChatStep, Conversation, ToolCall, Turn } from "@norilu/protocol";
export { ChatHTTPError, createHTTPTransport, type HTTPTransportOptions } from "./http.js";

export function createConversation(id: string, options?: HTTPTransportOptions): ConversationStore {
  return createConversationStore(id, createHTTPTransport(options));
}
