import type { ChatStep, ChatUpdate, Conversation, ToolCall, Turn } from "@norilu/protocol";

export interface ChatTransport {
  read(id: string, signal: AbortSignal): Promise<Conversation>;
  send(
    id: string,
    input: string,
    onUpdate: (event: ChatUpdate) => void,
    signal: AbortSignal,
  ): Promise<Turn>;
}

/** Set rejected for a definite request rejection. On send, the message was not admitted. */
export class ChatTransportError extends Error {
  constructor(message: string, readonly rejected = false) {
    super(message);
  }
}

export class OutcomeUnknownError extends Error {
  constructor(options?: ErrorOptions) {
    super("Reply unconfirmed. Refresh the conversation before sending again.", options);
  }
}

export type ChatMessage =
  | {
      readonly id: string;
      readonly role: "user";
      readonly text: string;
      readonly toolCalls?: never;
      readonly steps?: never;
    }
  | {
      readonly id: string;
      readonly role: "assistant";
      readonly text: string;
      readonly status: Turn["status"];
      readonly toolCalls: readonly ToolCall[];
      readonly steps: readonly ChatStep[];
    };

interface ConversationData {
  readonly conversation: Conversation | null;
  readonly pendingText: string;
  readonly phase: "idle" | "loading" | "sending" | "working" | "unconfirmed" | "error";
  readonly error: Error | null;
}

interface LocalTurn {
  readonly key: string;
  readonly input?: string;
}

export interface ConversationState extends ConversationData {
  readonly messages: readonly ChatMessage[];
  readonly canSend: boolean;
  readonly canRefresh: boolean;
}

export interface ConversationStore {
  getSnapshot(): ConversationState;
  subscribe(listener: (state: ConversationState) => void): () => void;
  refresh(): Promise<void>;
  send(input: string): Promise<void>;
  dispose(): void;
}

export interface ConversationStoreOptions {
  /** Refresh a saved in-progress reply until its status changes. Off by default. */
  followActive?: boolean;
}

function turnMessages(
  id: string,
  input: string | undefined,
  text: string,
  status: Turn["status"],
  toolCalls: ToolCall[] = [],
  steps?: readonly ChatStep[],
): ChatMessage[] {
  const messages: ChatMessage[] = [];
  if (input !== undefined) messages.push({ id: id + ":user", role: "user", text: input });
  messages.push({
    id: id + ":assistant",
    role: "assistant",
    text,
    status,
    toolCalls: steps?.flatMap((step) => step.toolCalls) ?? toolCalls,
    steps: steps ?? (toolCalls.length ? [{ id: "work", toolCalls }] : []),
  });
  return messages;
}

function updateToolCall(calls: readonly ToolCall[], call: ToolCall): ToolCall[] {
  const index = calls.findIndex(({ toolCallId }) => toolCallId === call.toolCallId);
  if (index < 0) return [...calls, call];
  const previous = calls[index];
  if (previous.toolName !== call.toolName) throw new Error("Tool call name changed during a reply");
  const next = [...calls];
  next[index] = { ...previous, ...call };
  return next;
}

function updateSteps(
  steps: readonly ChatStep[],
  event: Extract<ChatUpdate, { type: "step" | "tool" }>,
): ChatStep[] {
  const assigned = event.type === "tool"
    ? steps.find(({ toolCalls }) => toolCalls.some(({ toolCallId }) => toolCallId === event.toolCall.toolCallId))
    : undefined;
  if (assigned && event.stepId !== undefined && assigned.id !== event.stepId) {
    throw new Error("Tool call changed steps during a reply");
  }

  const id = event.stepId ?? assigned?.id ?? "work";
  const index = steps.findIndex((step) => step.id === id);
  const previous = steps[index] ?? { id, toolCalls: [] };
  const step = event.type === "step"
    ? { ...previous, text: event.text }
    : { ...previous, toolCalls: updateToolCall(previous.toolCalls, event.toolCall) };
  if (index < 0) return [...steps, step];
  const next = [...steps];
  next[index] = step;
  return next;
}

function replaceTurn(conversation: Conversation, turn: Turn): Conversation {
  const turns = [...conversation.turns];
  const index = turns.findIndex(({ id }) => id === turn.id);
  if (index < 0) turns.push(turn);
  else turns[index] = turn;
  return {
    ...conversation,
    status: turn.status === "completed" ? "idle" : turn.status,
    turns,
  };
}

function withActions(data: ConversationData, messages: readonly ChatMessage[]): ConversationState {
  const { phase, conversation } = data;
  const canRefresh = phase !== "loading" && phase !== "sending" && phase !== "working";
  const status = conversation?.status;
  const canSend =
    canRefresh &&
    phase !== "unconfirmed" &&
    status !== "in_progress" &&
    status !== "waiting" &&
    status !== "requires_action";
  return { ...data, messages, canSend, canRefresh };
}

/**
 * Create one store per signed-in user and conversation. Dispose it when either
 * changes. Aborting a view releases its transport; execution may continue.
 */
export function createConversationStore(
  id: string,
  transport: ChatTransport,
  { followActive = false }: ConversationStoreOptions = {},
): ConversationStore {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) throw new Error("Invalid conversation ID");
  const lifetime = new AbortController();
  const listeners = new Set<(state: ConversationState) => void>();
  const empty: ConversationData = {
    conversation: null,
    pendingText: "",
    phase: "idle",
    error: null,
  };
  let data = empty;
  let state = withActions(data, []);
  let savedMessages: readonly ChatMessage[] = [];
  let replySequence = 0;
  let pending: (LocalTurn & { steps: ChatStep[] }) | null = null;
  let activeRefresh: ReturnType<typeof setTimeout> | undefined;
  // Keep message keys stable when a streamed reply becomes a saved turn. Older
  // adapters also need the local user text until they project it themselves.
  let localTurns = new Map<string, LocalTurn>();

  function publish(snapshot: ConversationState) {
    state = snapshot;
    for (const listener of listeners) {
      if (state !== snapshot) break;
      listener(snapshot);
    }
  }

  function update(patch: Partial<ConversationData>) {
    if (lifetime.signal.aborted) return;
    data = { ...data, ...patch };
    const messages = pending
      ? [
          ...savedMessages,
          ...turnMessages(pending.key, pending.input, data.pendingText, "in_progress", undefined, pending.steps),
        ]
      : savedMessages;
    publish(withActions(data, messages));
  }

  function save(conversation: Conversation) {
    const retained = new Map<string, LocalTurn>();
    savedMessages = conversation.turns.flatMap((turn) => {
      const local = localTurns.get(turn.id);
      if (local) retained.set(turn.id, turn.input === undefined ? local : { key: local.key });
      return turnMessages(
        local?.key ?? "turn:" + turn.id,
        turn.input ?? local?.input,
        turn.output ?? "",
        turn.status,
        turn.toolCalls,
        turn.steps,
      );
    });
    localTurns = retained;
    update({ conversation, pendingText: "", phase: "idle", error: null });
    scheduleActiveRefresh(true);
  }

  function scheduleActiveRefresh(retryOnFailure: boolean) {
    if (followActive && !lifetime.signal.aborted && state.phase === "idle" && state.conversation?.status === "in_progress") {
      activeRefresh = setTimeout(() => void readSnapshot(retryOnFailure).catch(() => {}), 3000);
    }
  }

  function requireIdle() {
    lifetime.signal.throwIfAborted();
    if (!state.canRefresh) throw new Error("A conversation request is already active");
  }

  async function readSnapshot(retryOnFailure = false) {
    requireIdle();
    clearTimeout(activeRefresh);
    activeRefresh = undefined;
    const recover = state.phase === "unconfirmed";
    let conversation: Conversation;
    try {
      update({ phase: "loading", error: null });
      lifetime.signal.throwIfAborted();
      conversation = await transport.read(id, lifetime.signal);
    } catch (cause) {
      const error =
        cause instanceof Error ? cause : new Error("Could not load the conversation", { cause });
      if (retryOnFailure && !lifetime.signal.aborted && !(error instanceof ChatTransportError && error.rejected)) {
        update({ phase: "idle", error: null });
        scheduleActiveRefresh(false);
        return;
      }
      update({ phase: recover ? "unconfirmed" : "error", error });
      throw error;
    }
    if (!lifetime.signal.aborted) save(conversation);
  }

  return {
    getSnapshot: () => state,
    subscribe(listener) {
      lifetime.signal.throwIfAborted();
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    refresh: () => readSnapshot(),
    async send(input) {
      requireIdle();
      if (!state.canSend) throw new Error("Check the current reply before sending another message");
      input = input.trim();
      if (!input || input.length > 8000) {
        const error = new Error("Enter a message of 1 to 8,000 characters");
        update({ phase: "error", error });
        throw error;
      }

      const reply: NonNullable<typeof pending> = {
        key: "local:" + ++replySequence,
        input,
        steps: [],
      };
      pending = reply;
      let turn: Turn;
      try {
        update({ pendingText: "", phase: "sending", error: null });
        lifetime.signal.throwIfAborted();
        turn = await transport.send(
          id,
          input,
          (event) => {
            if (pending !== reply || lifetime.signal.aborted) return;
            if (event.type === "step" || event.type === "tool") {
              reply.steps = updateSteps(reply.steps, event);
            }
            update({
              phase: "working",
              pendingText: event.type === "text" ? data.pendingText + event.delta : data.pendingText,
            });
          },
          lifetime.signal,
        );
      } catch (cause) {
        pending = null;
        lifetime.signal.throwIfAborted();
        if (cause instanceof ChatTransportError && cause.rejected) {
          update({ pendingText: "", phase: "error", error: cause });
          throw cause;
        }
        const error = cause instanceof OutcomeUnknownError ? cause : new OutcomeUnknownError({ cause });
        update({ pendingText: "", phase: "unconfirmed", error });
        throw error;
      }

      pending = null;
      if (lifetime.signal.aborted) return;
      localTurns.set(turn.id, { key: reply.key, input });
      if (turn.steps === undefined && turn.toolCalls === undefined && reply.steps.length > 0) {
        turn = { ...turn, steps: reply.steps, toolCalls: reply.steps.flatMap((step) => step.toolCalls) };
      }
      save(replaceTurn(data.conversation ?? { id, status: "idle", turns: [] }, turn));
    },
    dispose() {
      if (lifetime.signal.aborted) return;
      lifetime.abort();
      clearTimeout(activeRefresh);
      pending = null;
      data = empty;
      savedMessages = [];
      localTurns.clear();
      try {
        publish({ ...withActions(empty, []), canSend: false, canRefresh: false });
      } finally {
        listeners.clear();
      }
    },
  };
}
