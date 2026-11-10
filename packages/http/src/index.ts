import { createConversationStore, type ConversationStore, type ConversationStoreOptions } from "@norilu/core";
import { createHTTPTransport, type HTTPTransportOptions } from "./http.js";

export { OutcomeUnknownError } from "@norilu/core";
export type { ChatMessage, ConversationState, ConversationStore } from "@norilu/core";
export type { ChatStep, Conversation, ToolCall, Turn } from "@norilu/protocol";
export { ChatHTTPError, createHTTPTransport, type HTTPTransportOptions } from "./http.js";

export type ConversationOptions = HTTPTransportOptions & ConversationStoreOptions;

export function createConversation(id: string, options?: ConversationOptions): ConversationStore {
  return createConversationStore(id, createHTTPTransport(options), options);
}
