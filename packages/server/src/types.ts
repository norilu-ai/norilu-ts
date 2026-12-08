export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export type EmbedPermission = "run" | "approve" | "upload" | "feedback" | "build";

export interface ThreadScope {
  /** External tenant / organization ID or a Norilu customer space ID (`cs_...`). */
  space: string;
  /** Optional external end-user ID for per-user thread isolation. */
  user?: string;
}

export interface NoriluOptions {
  /**
   * Workspace secret key (`nrl_sk_...`). Defaults to `process.env.NORILU_SECRET_KEY`
   * or `process.env.NORILU_API_KEY`.
   */
  apiKey?: string;
  /** Norilu API origin. Defaults to `process.env.NORILU_BASE_URL` or `"https://app.norilu.com"`. */
  baseUrl?: string;
  /** Custom fetch implementation (useful for testing or custom runtimes). */
  fetch?: typeof globalThis.fetch;
  /** Optional default request timeout in milliseconds. */
  timeoutMs?: number;
}

export interface ApprovalActor {
  id: string;
  role?: string;
  email?: string;
}
export interface ApprovalResolution {
  actor: ApprovalActor;
  note?: string;
}
export interface PendingApproval {
  thread_id: string;
  turn_id: string;
  space: string;
  user: string | null;
  agent_id: string;
  created_at: number;
  approvals: (PendingToolCall & { can_approve: boolean })[];
}
export interface ApprovalList {
  data: PendingApproval[];
}
export interface ListApprovalsOptions extends ThreadScope {
  tier?: string;
  signal?: AbortSignal;
}

export interface PendingToolCall {
  call_id: string;
  name: string;
  arguments: string | null;
  tier?: string;
  can_approve?: boolean;
}

export interface ToolActivity {
  id: string;
  session_id: string;
  turn_id: string;
  tool_call_id: string;
  tool_name: string;
  phase: "started" | "returned" | "result" | "failed" | "interrupted";
  detail: string;
  truncated: boolean;
  created_at: number;
  kind?: "specialist";
  response_index?: number;
}

export interface TurnUsage {
  requests: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
}

export interface RunResult {
  thread_id: string;
  id: string;
  session_id: string;
  status: "completed" | "requires_action" | "failed" | "cancelled";
  output: Json | null;
  approvals: PendingToolCall[];
  resolved_by?: ApprovalResolution;
  items: Json[];
  usage: TurnUsage;
  error?: { code: string; message: string } | null;
}

export interface ThreadMetadata {
  id: string;
  space: string;
  user: string | null;
  agent_id: string;
  version: number;
  created_at: string;
}

export interface SavedTurn {
  id: string;
  session_id: string;
  created_at: number;
  status: "in_progress" | "completed" | "requires_action" | "failed" | "cancelled";
  input: Json;
  error: { code: string; message: string } | null;
  activity: ToolActivity[];
  result: Omit<RunResult, "thread_id"> | null;
}

export interface ThreadSnapshot extends ThreadMetadata {
  session: {
    id: string;
    object: string;
    created_at: number;
    status: string;
    [key: string]: Json;
  };
  turns: SavedTurn[];
}

export interface ThreadList {
  data: ThreadMetadata[];
  next_cursor: string | null;
}

export type NoriluStreamEvent =
  | { type: "turn.started"; turn_id: string; session_id: string }
  | { type: "output_text.delta"; delta: string }
  | { type: "output_json.delta"; delta: string; response_index: number }
  | { type: "output_ui.preview"; value: Json; response_index: number }
  | { type: "tool.activity"; activity: ToolActivity }
  | { type: "turn.requires_action"; turn: Omit<RunResult, "thread_id"> }
  | { type: "turn.completed"; turn: Omit<RunResult, "thread_id"> }
  | {
      type: "turn.failed";
      turn_id: string;
      usage?: TurnUsage;
      error: { code: string; message: string };
    }
  | {
      type: "turn.cancelled";
      turn_id: string;
      usage?: TurnUsage;
      error: { code: string; message: string };
    }
  | { type: string; [key: string]: unknown };

export interface NoriluRunStream extends AsyncIterable<NoriluStreamEvent> {
  /** Thread ID returned in the `x-norilu-thread-id` response header, if present. */
  readonly threadId: string | null;
  /** Abort the underlying HTTP stream. */
  abort(): void;
}

export interface StartRunOptions extends ThreadScope {
  input: string;
  /** Auto-provision a Customer Space for an unknown external `space` ID (requires `spaces:write`). */
  autoCreateSpace?: boolean;
  /** Optional per-run hard spending cap in USD (forwarded as `max_cost_usd` when set). */
  maxCostUsd?: number;
  /** Safe retry key (auto-generated UUID when omitted). */
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export interface SendMessageOptions extends ThreadScope {
  input: string;
  maxCostUsd?: number;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export interface ApprovalDecision {
  callId: string;
  approve: boolean;
}

export interface ResumeRunOptions extends ThreadScope {
  actor?: ApprovalActor;
  note?: string;
  /** Turn ID waiting for approval. Resolved automatically from the thread when omitted. */
  turnId?: string;
  /** Explicit per-call decisions. */
  decisions?: ApprovalDecision[];
  /**
   * Convenience for approving or denying a single pending call.
   * Requires `callId`, or resolves the single pending call from `threads.get()`.
   */
  approved?: boolean;
  /** Optional single call ID paired with `approved`. */
  callId?: string;
  signal?: AbortSignal;
}

export interface CreateThreadOptions extends ThreadScope {
  autoCreateSpace?: boolean;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export interface ListThreadsOptions extends ThreadScope {
  cursor?: string;
  signal?: AbortSignal;
}

export interface BuildPolicy {
  /** Positive integer, at most 50. Defaults to 10 on the server. */
  maxAgents?: number;
  /** Omitted allows catalog tools; [] allows no tools. */
  allowedTools?: string[];
}
interface TokenOptions {
  space: string;
  user: string;
  buildPolicy?: BuildPolicy;
  /** Omitted grants every tier with approve permission. An empty array grants none. */
  approvalTiers?: string[];
  /** Optional allowlist of catalog or runtime tool names. */
  approvalTools?: string[];
  actor?: ApprovalActor;
  /** Allowed browser origins (required when `clientType` is `"browser"`, the default). */
  allowedOrigins?: string[];
  /** Token TTL in seconds (clamped server-side to 60–900, default 300). */
  ttlSeconds?: number;
  clientType?: "browser" | "mobile";
  appBundleId?: string;
  signal?: AbortSignal;
}

type BuildPermissions =
  | ["build", ...EmbedPermission[]]
  | [EmbedPermission, "build", ...EmbedPermission[]]
  | [EmbedPermission, EmbedPermission, "build", ...EmbedPermission[]]
  | [EmbedPermission, EmbedPermission, EmbedPermission, "build", ...EmbedPermission[]]
  | [EmbedPermission, EmbedPermission, EmbedPermission, EmbedPermission, "build"];
/** An agent is optional only when build permission is explicitly granted. */
export type CreateTokenOptions = TokenOptions &
  (
    | { agent: string; permissions?: EmbedPermission[] }
    | { agent?: string; permissions: BuildPermissions }
  );

export interface ScopedToken {
  token: string;
  tokenId: string;
  expiresAt: string;
  /** Wire-compatible alias so `ScopedToken` can be returned directly from `@norilu/client` `getToken()`. */
  expires_at: string;
  scope: {
    space: string;
    user: string;
    agent_id: string | null;
    build_policy?: BuildPolicy;
    permissions: EmbedPermission[];
    approval_tiers?: string[];
    approval_tools?: string[];
    actor?: ApprovalActor;
  };
}

export type RevokeTokenOptions =
  | { tokenId: string; signal?: AbortSignal }
  | { space: string; user: string; signal?: AbortSignal };

export type ConnectLinkProvider = "google-analytics" | "google-search-console" | "gmail" | "github";

export type ConnectLinkLevel =
  | "read"
  | "draft"
  | "send"
  | "read-draft"
  | "read-send"
  | "draft-send"
  | "read-draft-send"
  | "pull-request"
  | "collaborate";

export interface CreateConnectLinkOptions {
  provider: ConnectLinkProvider;
  /** Access level for the provider (defaults to `"read"`). */
  level?: ConnectLinkLevel;
  /** Approved HTTPS return URL configured for customer connect links. */
  returnUrl: string;
  signal?: AbortSignal;
}

export interface ConnectLink {
  /** Connect link ID (`cl_...`). */
  id: string;
  /** Single-use hosted consent URL (`/connect/...`). */
  url: string;
  /** ISO-8601 expiration timestamp. */
  expiresAt: string;
}

export interface RevokeConnectLinkOptions {
  signal?: AbortSignal;
}

export interface RevokeConnectLinkResult {
  revoked: boolean;
}
