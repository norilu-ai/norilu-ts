/** Browser visitor projection of product/packages/contracts/{chat,sessions,embed}. */
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type FinalOutput = string | { [key: string]: Json } | null;
export interface PendingToolCall {
  call_id: string;
  name: string;
  arguments: string | null;
}
export interface ToolActivity {
  id: string;
  session_id: string;
  turn_id: string;
  tool_call_id: string;
  tool_name: string;
  kind?: "specialist";
  response_index?: number;
  created_at: number;
  phase: "started" | "returned" | "result" | "failed" | "interrupted";
  detail: "";
  truncated: boolean;
}
export interface GenerativeReply {
  format: "norilu.ui.v2";
  design_system_id: string;
  design_system_version: number;
  summary: string;
  ui: string;
}
export interface TurnResult {
  can_approve: boolean;
  id: string;
  session_id: string;
  status: "completed" | "requires_action";
  output: FinalOutput;
  items: never[];
  approvals: PendingToolCall[];
  usage: Record<string, Json>;
  artifacts?: Artifact[];
}
export interface SavedTurn {
  id: string;
  session_id: string;
  created_at: number;
  status: "in_progress" | "completed" | "requires_action" | "failed" | "cancelled";
  input:
    | { type: "message"; input: string; idempotency_key?: string; file_ids?: string[] }
    | { type: "approval"; decisions: Decision[] };
  result: TurnResult | null;
  error: { code: string; message: string } | null;
  activity: ToolActivity[];
}
export interface ThreadSummary {
  id: string;
  agent_id: string;
  space: string;
  user: string;
  version: number;
  created_at: string;
}
export interface ThreadSnapshot extends ThreadSummary {
  session: {
    id: string;
    created_at: number;
    status: "idle" | "in_progress" | "requires_action" | "failed" | "cancelled";
    recovery?: { status: "interrupted" | "waiting" | "blocked"; turn_id: string };
  };
  turns: SavedTurn[];
  can_approve: boolean;
  artifacts?: Artifact[];
}
export interface ThreadPage {
  data: ThreadSummary[];
  next_cursor: string | null;
}
export interface Artifact {
  id: string;
  revision: number;
  title: string;
  session_id: string;
  turn_id: string;
  created_at: number;
  entrypoint: string;
  preview: string | null;
  files: { path: string; bytes: number; media_type: string; sha256: string }[];
  purpose?: "attachment";
}
export type UploadedFile = Artifact;
export interface Decision {
  call_id: string;
  approve: boolean;
}
export type ChatEvent =
  | { type: "turn.started"; turn_id: string; session_id: string }
  | { type: "tool.activity"; activity: ToolActivity }
  | { type: "output_text.delta"; delta: string }
  | { type: "output_json.delta"; delta: string; response_index: number }
  | { type: "output_ui.preview"; value: GenerativeReply; response_index: number }
  | { type: "turn.completed" | "turn.requires_action"; turn: TurnResult }
  | {
      type: "turn.failed" | "turn.cancelled";
      turn_id: string;
      error: { code: string; message: string };
    };
