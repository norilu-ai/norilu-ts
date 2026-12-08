export type * from "./browser-v1.generated";
import type { components } from "./browser-v1.generated";
/** Public wire types come from the browser-audience OpenAPI contract. */
export type ApprovalList = components["schemas"]["PendingApprovalQueue"];
export type PendingApproval = ApprovalList["data"][number];
export type OperationReceipt = components["schemas"]["EmbedOperationReceipt"];
export type ThreadSnapshot = components["schemas"]["EmbedThreadSnapshot"];
export type ThreadPage = components["schemas"]["EmbedThreadPage"];
export type ThreadSummary = ThreadPage["data"][number];
export type SavedTurn = ThreadSnapshot["turns"][number];
export type TurnResult = components["schemas"]["EmbedTurnResult"];
export type FinalOutput = TurnResult["output"];
export type PendingToolCall = TurnResult["approvals"][number];
export type Artifact = components["schemas"]["Output"];
export type UploadedFile = Artifact;
export type ChatEvent = components["schemas"]["EmbedEvent"];
export type ToolActivity = Extract<ChatEvent, { type: "tool.activity" }>["activity"];
export type GenerativeReply = Extract<ChatEvent, { type: "output_ui.preview" }>["value"];
export type Decision = components["schemas"]["EmbedDecision"]["decisions"][number];
export type MessageRequest = components["schemas"]["EmbedMessage"];
export type DecisionRequest = components["schemas"]["EmbedDecision"];
export type IssueRequest = components["schemas"]["EmbedIssue"];
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export type Agent = components["schemas"]["EmbedAgent"];
export type AgentList = components["schemas"]["EmbedAgentList"];
export type CreateAgentInput = components["schemas"]["EmbedAgentInput"];
export type UpdateAgentInput = components["schemas"]["EmbedAgentUpdate"];

export type DraftAgentInput = components["schemas"]["EmbedAgentDraftRequest"];
