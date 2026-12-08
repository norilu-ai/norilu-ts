import type {
  Agent,
  AgentList,
  CreateAgentInput,
  DraftAgentInput,
  UpdateAgentInput,
  ApprovalList,
  Artifact,
  MessageRequest,
  DecisionRequest,
  IssueRequest,
  OperationReceipt,
  Decision,
  FinalOutput,
  GenerativeReply,
  PendingToolCall,
  ThreadPage,
  ThreadSnapshot,
  ThreadSummary,
  ToolActivity,
  TurnResult,
  UploadedFile,
  ChatEvent,
} from "./contract";
import { createStore, type ReadableStore } from "./store";
import {
  createTransport,
  jsonRequest,
  isRecord,
  NoriluClientError,
  type ClientOptions,
  type Transport,
} from "./transport";
import {
  readApprovalList,
  readResult,
  readSnapshot,
  readStream,
  isSummary,
  isArtifact,
  readOperationReceipt,
} from "./stream";
import { resolveNoriluTheme, type NoriluTheme } from "./theme";
export * from "./contract";
export * from "./theme";
export { NoriluClientError, type ClientOptions, type ClientToken } from "./transport";
export type { ReadableStore } from "./store";

export interface ToolCallStep {
  callId: string;
  tool: string;
  label: string;
  category?: string;
  status: "running" | "completed" | "failed" | "interrupted" | "requires_action";
  startedAt?: number;
  completedAt?: number;
  durationMs?: number;
  inputSummary?: string;
  outputSummary?: string;
  error?: string;
}
export interface ThreadMessage {
  id: string;
  turnId: string | null;
  role: "user" | "assistant";
  text: string;
  artifacts?: Artifact[];
  output?: FinalOutput;
  ui?: GenerativeReply;
  fileIds?: string[];
  status?: "in_progress" | "completed" | "requires_action" | "failed" | "cancelled";
  toolCalls?: ToolCallStep[];
  error?: { code: string; message: string };
}
export interface ActiveStream {
  turnId: string | null;
  text: string;
  json: Readonly<Record<number, string>>;
  toolActivity: ToolActivity[];
  toolCalls: ToolCallStep[];
  uiPreview: GenerativeReply | null;
}
export interface ThreadState {
  threadId: string | null;
  pendingOperation: OperationReceipt | null;
  status:
    | "idle"
    | "loading"
    | "streaming"
    | "requires_action"
    | "waiting"
    | "error"
    | "unconfirmed";
  messages: ThreadMessage[];
  activeStream: ActiveStream | null;
  pendingApproval: { turnId: string; calls: PendingToolCall[]; canApprove: boolean } | null;
  connectorRequired: { provider: string; reason: string } | null;
  error: NoriluClientError | null;
}
export interface SendOptions {
  fileIds?: string[];
  files?: { file: Blob; name: string }[];
  idempotencyKey?: string;
}
export interface ThreadClient extends ReadableStore<ThreadState> {
  readonly store: ReadableStore<ThreadState>;
  send(input: string, options?: SendOptions): Promise<void>;
  approve(decisions: Decision[], options?: { idempotencyKey?: string }): Promise<void>;
  approveAll(): Promise<void>;
  denyAll(): Promise<void>;
  cancel(): Promise<void>;
  refresh(): Promise<void>;
  reportIssue(turnId: string, issue: { reason: string; expectedBehavior?: string }): Promise<void>;
  uploadFile(file: Blob, name?: string): Promise<UploadedFile>;
  downloadArtifact(artifactId: string): Promise<Blob>;
  dispose(): void;
}
const active = (): ActiveStream => ({
  turnId: null,
  text: "",
  json: {},
  toolActivity: [],
  toolCalls: [],
  uiPreview: null,
});
function uiOutput(output: FinalOutput): GenerativeReply | undefined {
  if (
    isRecord(output) &&
    output.format === "norilu.ui.v2" &&
    typeof output.ui === "string" &&
    typeof output.summary === "string" &&
    typeof output.design_system_id === "string" &&
    typeof output.design_system_version === "number"
  )
    return {
      format: "norilu.ui.v2",
      ui: output.ui,
      summary: output.summary,
      design_system_id: output.design_system_id,
      design_system_version: output.design_system_version,
    };
}
function steps(activity: ToolActivity[], approvals: PendingToolCall[] = []) {
  const calls = new Map<string, ToolCallStep>();
  for (const event of activity) {
    const previous = calls.get(event.tool_call_id);
    const start = previous?.startedAt ?? (event.phase === "started" ? event.created_at : undefined);
    const end = previous?.completedAt ?? (event.phase === "started" ? undefined : event.created_at);
    let status: ToolCallStep["status"] =
      event.phase === "started" && previous?.status !== "completed" ? "running" : "completed";
    if (event.phase === "failed" || previous?.status === "failed") status = "failed";
    else if (event.phase === "interrupted" || previous?.status === "interrupted")
      status = "interrupted";
    calls.set(event.tool_call_id, {
      callId: event.tool_call_id,
      tool: event.tool_name,
      label: event.tool_name,
      category: event.kind,
      status,
      startedAt: start,
      completedAt: end,
      durationMs: start !== undefined && end !== undefined ? Math.max(0, end - start) : undefined,
    });
  }
  for (const call of approvals)
    calls.set(call.call_id, {
      ...calls.get(call.call_id),
      callId: call.call_id,
      tool: call.name,
      label: call.name,
      status: "requires_action",
    });
  return [...calls.values()];
}
function assistant(result: TurnResult, activity: ToolActivity[]): ThreadMessage {
  const ui = uiOutput(result.output);
  return {
    id: "assistant:" + result.id,
    turnId: result.id,
    role: "assistant",
    text: typeof result.output === "string" ? result.output : (ui?.summary ?? ""),
    output: result.output,
    ui,
    artifacts: result.artifacts,
    status: result.status,
    toolCalls: steps(activity, result.approvals),
  };
}
const isUnknownWrite = (error: { code: string } | null | undefined) =>
  error?.code === "write_outcome_unknown";
function snapshotState(snapshot: ThreadSnapshot): ThreadState {
  const messages: ThreadMessage[] = [];
  for (const turn of snapshot.turns) {
    if (turn.input.type === "message")
      messages.push({
        id: "user:" + turn.id,
        turnId: turn.id,
        role: "user",
        text: turn.input.input,
        fileIds: turn.input.file_ids,
      });
    if (turn.result)
      messages.push({
        ...assistant(turn.result, turn.activity),
        artifacts:
          turn.result.artifacts ??
          snapshot.artifacts?.filter((artifact) => artifact.turn_id === turn.id),
      });
    else
      messages.push({
        id: "assistant:" + turn.id,
        turnId: turn.id,
        role: "assistant",
        text: "",
        status: turn.status,
        toolCalls: steps(turn.activity),
        error: turn.error ?? undefined,
      });
  }
  const last = snapshot.turns.at(-1);
  const pending =
    snapshot.session.status === "requires_action" && last?.result?.status === "requires_action"
      ? { turnId: last.id, calls: last.result.approvals, canApprove: last.result.can_approve }
      : null;
  const waiting =
    last?.error?.code === "execution_waiting" || snapshot.session.recovery !== undefined;
  const unknownWrite = isUnknownWrite(last?.error);
  return {
    threadId: snapshot.id,
    pendingOperation: null,
    status: unknownWrite
      ? "unconfirmed"
      : pending
        ? "requires_action"
        : waiting || snapshot.session.status === "in_progress"
          ? "waiting"
          : "idle",
    messages,
    activeStream: null,
    pendingApproval: pending,
    connectorRequired: null,
    error:
      unknownWrite && last?.error
        ? new NoriluClientError(0, last.error.code, last.error.message)
        : null,
  };
}
function errorValue(cause: unknown) {
  return cause instanceof NoriluClientError
    ? cause
    : new NoriluClientError(
        0,
        "outcome_unknown",
        cause instanceof Error ? cause.message : "The request could not be confirmed.",
        undefined,
        { cause },
      );
}
const identifier = (value: string) => {
  if (!value || value.length > 4096) throw new Error("An identifier is required");
  return encodeURIComponent(value);
};

function readAgentInput(value: unknown): Omit<Agent, "id" | "version" | "scope"> {
  if (
    !isRecord(value) ||
    typeof value.name !== "string" ||
    typeof value.instructions !== "string" ||
    (value.description !== undefined && typeof value.description !== "string") ||
    !Array.isArray(value.tools) ||
    !value.tools.every((tool): tool is string => typeof tool === "string") ||
    !Array.isArray(value.approvalRequiredTools) ||
    !value.approvalRequiredTools.every((tool): tool is string => typeof tool === "string")
  )
    throw new NoriluClientError(0, "invalid_response", "Invalid agent definition");
  return {
    name: value.name,
    instructions: value.instructions,
    tools: value.tools,
    approvalRequiredTools: value.approvalRequiredTools,
    ...(value.description === undefined ? {} : { description: value.description }),
  };
}

function readAgent(value: unknown): Agent {
  const input = readAgentInput(value);
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    !/^def_[a-zA-Z0-9_-]+$/.test(value.id) ||
    typeof value.version !== "number" ||
    !Number.isInteger(value.version) ||
    value.version < 1 ||
    !["space", "workspace"].includes(String(value.scope))
  )
    throw new NoriluClientError(0, "invalid_response", "Invalid agent definition");
  return {
    ...input,
    id: value.id,
    version: value.version,
    scope: value.scope === "space" ? "space" : "workspace",
  };
}

export function createNoriluClient(options: ClientOptions) {
  const transport = createTransport(options);
  const handles = new Set<ThreadClient>();
  const listStore = createStore<{ threads: ThreadSummary[]; nextCursor: string | null }>({
    threads: [],
    nextCursor: null,
  });
  const remember = (summary: ThreadSummary) => {
    transport.assertActive();
    const state = listStore.getSnapshot();
    const index = state.threads.findIndex(({ id }) => id === summary.id);
    const threads = [...state.threads];
    if (index < 0) threads.unshift(summary);
    else threads[index] = summary;
    listStore.set({ ...state, threads });
  };
  const threads = {
    getSnapshot: listStore.getSnapshot,
    subscribe: listStore.subscribe,
    select: listStore.select,
    async list({ after }: { after?: string } = {}): Promise<ThreadPage> {
      const value: unknown = await (
        await transport.request("/threads" + (after ? "?after=" + encodeURIComponent(after) : ""))
      ).json();
      if (
        !isRecord(value) ||
        !Array.isArray(value.data) ||
        !value.data.every(isSummary) ||
        !(value.next_cursor === null || typeof value.next_cursor === "string")
      )
        throw new NoriluClientError(0, "invalid_response", "Invalid thread list");
      const page: ThreadPage = { data: value.data, next_cursor: value.next_cursor };
      transport.assertActive();
      const existing = after ? listStore.getSnapshot().threads : [];
      listStore.set({
        threads: [
          ...existing.filter((item) => !page.data.some(({ id }) => id === item.id)),
          ...page.data,
        ],
        nextCursor: page.next_cursor,
      });
      return page;
    },
    async create({
      agentId,
      idempotencyKey,
    }: {
      agentId: string;
      idempotencyKey?: string;
    }): Promise<ThreadSnapshot> {
      const snapshot = readSnapshot(
        await (
          await transport.request(
            "/threads",
            jsonRequest({
              agent_id: agentId,
              idempotency_key: idempotencyKey ?? crypto.randomUUID(),
            }),
          )
        ).json(),
        agentId,
      );
      remember(snapshot);
      return snapshot;
    },
    async get(id: string) {
      const snapshot = readSnapshot(
        await (await transport.request("/threads/" + identifier(id))).json(),
        undefined,
        id,
      );
      remember(snapshot);
      return snapshot;
    },
    async delete(id: string) {
      await transport.request("/threads/" + identifier(id), { method: "DELETE" });
      transport.assertActive();
      const state = listStore.getSnapshot();
      listStore.set({ ...state, threads: state.threads.filter((item) => item.id !== id) });
      for (const handle of handles) if (handle.getSnapshot().threadId === id) handle.dispose();
    },
  };
  return {
    agents: {
      async draft(input: DraftAgentInput): Promise<CreateAgentInput> {
        return readAgentInput(
          await (await transport.request("/agents/draft", jsonRequest(input))).json(),
        );
      },
      async list(): Promise<AgentList> {
        const value: unknown = await (await transport.request("/agents")).json();
        if (!isRecord(value) || !Array.isArray(value.data))
          throw new NoriluClientError(0, "invalid_response", "Invalid agent list");
        return { data: value.data.map(readAgent) };
      },
      async create(input: CreateAgentInput): Promise<Agent> {
        return readAgent(await (await transport.request("/agents", jsonRequest(input))).json());
      },
      async update(agentId: string, input: UpdateAgentInput): Promise<Agent> {
        return readAgent(
          await (
            await transport.request("/agents/" + identifier(agentId), {
              ...jsonRequest(input),
              method: "PATCH",
            })
          ).json(),
        );
      },
      async delete(agentId: string): Promise<void> {
        await transport.request("/agents/" + identifier(agentId), { method: "DELETE" });
      },
    },
    threads,
    approvals: {
      async list({
        tier,
        signal,
      }: { tier?: string; signal?: AbortSignal } = {}): Promise<ApprovalList> {
        const value: unknown = await (
          await transport.request(
            "/approvals" + (tier === undefined ? "" : "?tier=" + encodeURIComponent(tier)),
            { signal },
          )
        ).json();
        transport.assertActive();
        return readApprovalList(value);
      },
      async resolve(
        threadId: string,
        turnId: string,
        decisions: Decision[],
        options: { note?: string; idempotencyKey?: string; signal?: AbortSignal } = {},
      ): Promise<TurnResult> {
        const value: unknown = await (
          await transport.request("/threads/" + identifier(threadId) + "/decisions", {
            ...jsonRequest({
              turn_id: turnId,
              decisions,
              stream: false,
              idempotency_key: options.idempotencyKey ?? crypto.randomUUID(),
              ...(options.note === undefined ? {} : { note: options.note }),
            } satisfies DecisionRequest),
            signal: options.signal,
          })
        ).json();
        transport.assertActive();
        return readResult(value);
      },
    },
    async getTheme(): Promise<NoriluTheme> {
      const value: unknown = await (await transport.request("/theme")).json();
      transport.assertActive();
      if (!isRecord(value))
        throw new NoriluClientError(0, "invalid_response", "Invalid embed theme response");
      const parsed = value as NoriluTheme;
      try {
        resolveNoriluTheme({}, parsed, "light");
        resolveNoriluTheme({}, parsed, "dark");
      } catch (cause) {
        throw new NoriluClientError(
          0,
          "invalid_response",
          cause instanceof Error ? cause.message : "Invalid embed theme response",
          undefined,
          { cause },
        );
      }
      return parsed;
    },
    thread({ agentId, threadId }: { agentId: string; threadId?: string }): ThreadClient {
      transport.assertActive();
      if (!agentId) throw new Error("agentId is required");
      const handle = createThread(transport, agentId, threadId, threads, () =>
        handles.delete(handle),
      );
      handles.add(handle);
      return handle;
    },
    dispose() {
      transport.dispose();
      for (const handle of handles) handle.dispose();
      listStore.set({ threads: [], nextCursor: null });
      listStore.clear();
    },
  };
}
export type NoriluClient = ReturnType<typeof createNoriluClient>;

function createThread(
  transport: Transport,
  agentId: string,
  threadId: string | undefined,
  threads: {
    create(options: { agentId: string; idempotencyKey?: string }): Promise<ThreadSnapshot>;
  },
  onDispose: () => void,
): ThreadClient {
  const empty: ThreadState = {
    threadId: threadId ?? null,
    pendingOperation: null,
    status: "idle",
    messages: [],
    activeStream: null,
    pendingApproval: null,
    connectorRequired: null,
    error: null,
  };
  const store = createStore(empty);
  const lifetime = new AbortController();
  let busy = false;
  const set = (next: ThreadState) => {
    if (!lifetime.signal.aborted && !transport.signal.aborted) store.set(next);
  };
  const request = (suffix: string, init: RequestInit = {}) => {
    lifetime.signal.throwIfAborted();
    const id = store.getSnapshot().threadId;
    if (!id) throw new Error("Create or send to this thread first");
    return transport.request("/threads/" + identifier(id) + suffix, {
      ...init,
      signal: lifetime.signal,
    });
  };
  const begin = () => {
    lifetime.signal.throwIfAborted();
    transport.assertActive();
    if (busy) throw new Error("A thread request is already active");
    busy = true;
  };
  let creationKey: string | undefined;
  const ensure = async () => {
    if (!store.getSnapshot().threadId) {
      const snapshot = await threads.create({
        agentId,
        idempotencyKey: (creationKey ??= crypto.randomUUID()),
      });
      set(snapshotState(snapshot));
    }
  };
  const fail = (cause: unknown, uncertain: boolean) => {
    const error = errorValue(cause),
      state = store.getSnapshot();
    if (error.code === "token_revoked") transport.revoke();
    set({
      ...state,
      status:
        error.code === "token_revoked"
          ? "error"
          : uncertain || error.status === 409
            ? "unconfirmed"
            : state.pendingApproval
              ? "requires_action"
              : "error",
      pendingApproval: error.code === "token_revoked" ? null : state.pendingApproval,
      pendingOperation: uncertain || error.status === 409 ? state.pendingOperation : null,
      messages:
        !uncertain && error.status !== 409 && state.pendingOperation?.kind === "message"
          ? state.messages.filter(({ id }) => id !== "user:" + state.pendingOperation?.request_key)
          : state.messages,
      error,
    });
  };
  const consume = async (response: Response) => {
    await readStream(response, (event: ChatEvent) => {
      transport.assertActive();
      const state = store.getSnapshot(),
        stream = state.activeStream ?? active();
      switch (event.type) {
        case "turn.started":
          set({
            ...state,
            status: "streaming",
            activeStream: { ...stream, turnId: event.turn_id },
            pendingOperation: state.pendingOperation
              ? { ...state.pendingOperation, turn_id: event.turn_id, status: "in_progress" }
              : null,
            messages: state.messages.map((message) =>
              message.role === "user" && message.turnId === null
                ? { ...message, turnId: event.turn_id }
                : message,
            ),
          });
          break;
        case "output_text.delta":
          set({
            ...state,
            status: "streaming",
            activeStream: { ...stream, text: stream.text + event.delta },
          });
          break;
        case "output_json.delta":
          set({
            ...state,
            activeStream: {
              ...stream,
              json: {
                ...stream.json,
                [event.response_index]: (stream.json[event.response_index] ?? "") + event.delta,
              },
            },
          });
          break;
        case "output_ui.preview":
          set({ ...state, activeStream: { ...stream, uiPreview: event.value } });
          break;
        case "tool.activity": {
          if (stream.toolActivity.some(({ id }) => id === event.activity.id)) break;
          const toolActivity = [...stream.toolActivity, event.activity];
          set({
            ...state,
            activeStream: { ...stream, toolActivity, toolCalls: steps(toolActivity) },
          });
          break;
        }
        case "turn.completed":
        case "turn.requires_action": {
          const result = event.turn;
          const message = assistant(result, stream.toolActivity);
          set({
            ...state,
            status: result.status === "requires_action" ? "requires_action" : "idle",
            activeStream: null,
            pendingOperation: null,
            pendingApproval:
              result.status === "requires_action"
                ? {
                    turnId: result.id,
                    calls: result.approvals,
                    canApprove: result.can_approve,
                  }
                : null,
            messages: [...state.messages.filter(({ id }) => id !== message.id), message],
            error: null,
          });
          break;
        }
        case "turn.failed":
        case "turn.cancelled": {
          const error = new NoriluClientError(0, event.error.code, event.error.message);
          const waiting = event.error.code === "execution_waiting";
          const unknownWrite = isUnknownWrite(event.error);
          set({
            ...state,
            status: unknownWrite
              ? "unconfirmed"
              : waiting
                ? "waiting"
                : event.type === "turn.cancelled"
                  ? "idle"
                  : "error",
            activeStream: null,
            pendingOperation:
              unknownWrite && state.pendingOperation
                ? { ...state.pendingOperation, turn_id: event.turn_id, status: "failed" }
                : null,
            pendingApproval: null,
            messages: [
              ...state.messages.filter(({ id }) => id !== "assistant:" + event.turn_id),
              {
                id: "assistant:" + event.turn_id,
                turnId: event.turn_id,
                role: "assistant",
                text: stream.text,
                status: event.type === "turn.cancelled" ? "cancelled" : "failed",
                error: event.error,
                toolCalls: stream.toolCalls,
              },
            ],
            error: unknownWrite ? error : waiting || event.type === "turn.cancelled" ? null : error,
          });
          break;
        }
      }
    });
  };
  const sendTurn = async (suffix: string, body: unknown) => {
    let accepted = false;
    try {
      const response = await request(suffix, {
        ...jsonRequest(body),
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      });
      accepted = true;
      await consume(response);
    } catch (cause) {
      fail(
        cause,
        accepted ||
          !(cause instanceof NoriluClientError && cause.status >= 400 && cause.status < 500),
      );
      throw cause;
    }
  };
  const handle: ThreadClient = {
    getSnapshot: store.getSnapshot,
    subscribe: store.subscribe,
    select: store.select,
    store: { getSnapshot: store.getSnapshot, subscribe: store.subscribe, select: store.select },
    async refresh() {
      begin();
      const previous = store.getSnapshot();
      try {
        if (!previous.threadId) return;
        set({ ...previous, status: "loading", error: null });
        let receipt = previous.pendingOperation;
        if (receipt) {
          try {
            const response = await request(
              "/operations/" + identifier(receipt.request_key) + "?kind=" + receipt.kind,
            );
            receipt = readOperationReceipt(await response.json(), receipt);
          } catch (cause) {
            if (
              !(
                cause instanceof NoriluClientError &&
                (cause.status === 404 || cause.status === 410)
              )
            )
              throw cause;
            receipt = { ...receipt, status: "unknown" };
          }
        }
        const snapshot = readSnapshot(await (await request("")).json(), agentId, previous.threadId);
        transport.assertActive();
        const next = snapshotState(snapshot);
        if (receipt) {
          const turn = snapshot.turns.find(({ id }) => id === receipt.turn_id);
          const confirmed =
            turn &&
            receipt.status !== "unknown" &&
            receipt.status !== "in_progress" &&
            turn.status === receipt.status;
          const unknownWrite = next.status === "unconfirmed" || isUnknownWrite(turn?.error);
          if (!confirmed || unknownWrite) {
            next.status =
              !unknownWrite && receipt.status === "in_progress" && turn ? "waiting" : "unconfirmed";
            if (isUnknownWrite(turn?.error) && turn?.error)
              next.error = new NoriluClientError(0, turn.error.code, turn.error.message);
            next.pendingOperation = receipt;
            next.activeStream = previous.activeStream;
            const optimistic = previous.messages.find(
              ({ id }) => id === "user:" + receipt.request_key,
            );
            if (optimistic && !turn) next.messages = [...next.messages, optimistic];
          }
        }
        set(next);
      } catch (cause) {
        fail(cause, previous.status === "unconfirmed" || previous.pendingOperation !== null);
        throw cause;
      } finally {
        busy = false;
      }
    },
    async send(input, options = {}) {
      input = input.trim();
      if (!input || input.length > 8000)
        throw new Error("Enter a message of 1 to 8,000 characters");
      if (["unconfirmed", "requires_action", "waiting"].includes(store.getSnapshot().status))
        throw new Error("Resolve or refresh the current turn before sending again");
      begin();
      try {
        await ensure();
        const fileIds = [...(options.fileIds ?? [])];
        for (const { file, name } of options.files ?? [])
          fileIds.push((await upload(file, name)).id);
        const key = options.idempotencyKey ?? crypto.randomUUID();
        const state = store.getSnapshot();
        set({
          ...state,
          status: "streaming",
          pendingOperation: { request_key: key, kind: "message", turn_id: null, status: "unknown" },
          activeStream: active(),
          pendingApproval: null,
          error: null,
          messages: [
            ...state.messages,
            { id: "user:" + key, turnId: null, role: "user", text: input, fileIds },
          ],
        });
        await sendTurn("/messages", {
          input,
          idempotency_key: key,
          file_ids: fileIds,
          stream: true,
        } satisfies MessageRequest);
      } finally {
        busy = false;
      }
    },
    async approve(decisions, options = {}) {
      const pending = store.getSnapshot().pendingApproval;
      if (
        pending &&
        (!pending.canApprove || pending.calls.some((call) => call.can_approve === false))
      )
        throw new NoriluClientError(
          403,
          "approval_permission_required",
          "This token cannot approve tool calls",
        );
      if (!pending || store.getSnapshot().status !== "requires_action")
        throw new Error("No confirmed pending approval. Refresh the thread first.");
      const ids = new Set(decisions.map(({ call_id }) => call_id));
      if (
        ids.size !== decisions.length ||
        ids.size !== pending.calls.length ||
        !pending.calls.every(({ call_id }) => ids.has(call_id)) ||
        !decisions.every(({ approve }) => typeof approve === "boolean")
      )
        throw new Error("Decisions must cover every exact pending call once");
      begin();
      try {
        const state = store.getSnapshot();
        const key = options.idempotencyKey ?? crypto.randomUUID();
        set({
          ...state,
          status: "streaming",
          activeStream: active(),
          error: null,
          pendingOperation: {
            request_key: key,
            kind: "approval",
            turn_id: null,
            status: "unknown",
          },
        });
        await sendTurn("/decisions", {
          turn_id: pending.turnId,
          decisions,
          idempotency_key: key,
          stream: true,
        } satisfies DecisionRequest);
      } finally {
        busy = false;
      }
    },
    async approveAll() {
      const pending = store.getSnapshot().pendingApproval;
      if (!pending) throw new Error("No pending approval");
      await handle.approve(pending.calls.map(({ call_id }) => ({ call_id, approve: true })));
    },
    async denyAll() {
      const pending = store.getSnapshot().pendingApproval;
      if (!pending) throw new Error("No pending approval");
      await handle.approve(pending.calls.map(({ call_id }) => ({ call_id, approve: false })));
    },
    async cancel() {
      await request("/cancel", jsonRequest({}));
      if (!busy) await handle.refresh();
    },
    async reportIssue(turnId, { reason, expectedBehavior }) {
      await request(
        "/issues",
        jsonRequest({
          turn_id: turnId,
          idempotency_key: crypto.randomUUID(),
          reason,
          ...(expectedBehavior === undefined ? {} : { expected_behavior: expectedBehavior }),
        } satisfies IssueRequest),
      );
    },
    async uploadFile(file, name) {
      begin();
      try {
        await ensure();
        return await upload(file, name);
      } finally {
        busy = false;
      }
    },
    async downloadArtifact(artifactId) {
      const file = await (await request("/artifacts/" + identifier(artifactId))).blob();
      transport.assertActive();
      lifetime.signal.throwIfAborted();
      return file;
    },
    dispose() {
      lifetime.abort();
      store.set({ ...empty, threadId: null });
      store.clear();
      onDispose();
    },
  };
  async function upload(
    file: Blob,
    name = "name" in file && typeof file.name === "string" ? file.name : "attachment",
  ) {
    const value: unknown = await (
      await request("/files", {
        method: "POST",
        body: file,
        headers: {
          "Content-Type": "application/octet-stream",
          "x-norilu-file-name": encodeURIComponent(name),
        },
      })
    ).json();
    transport.assertActive();
    lifetime.signal.throwIfAborted();
    if (!isArtifact(value))
      throw new NoriluClientError(0, "invalid_response", "Invalid uploaded file response");
    return value;
  }
  return handle;
}
