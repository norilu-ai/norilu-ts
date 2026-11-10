import type { components } from "@norilu/client/contract";
import { createParser } from "eventsource-parser";

export type Conversation = components["schemas"]["Conversation"];
export type Turn = components["schemas"]["Turn"];

interface ConversationData {
  readonly conversation: Conversation | null;
  readonly pendingText: string;
  readonly phase: "idle" | "loading" | "sending" | "working" | "unconfirmed" | "error";
}

export interface ConversationState extends ConversationData {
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

export class ChatHTTPError extends Error {
  constructor(readonly status: number) {
    super("The application returned HTTP " + status);
  }
}

export class OutcomeUnknownError extends Error {
  constructor(options?: ErrorOptions) {
    super("Reply unconfirmed. Refresh the conversation before sending again.", options);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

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

function isTurn(value: unknown): value is Turn {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    value.id.length > 0 &&
    turnStatuses.has(value.status) &&
    (typeof value.output === "string" || value.output === null)
  );
}

function isConversation(value: unknown, id: string): value is Conversation {
  return (
    isRecord(value) &&
    value.id === id &&
    conversationStatuses.has(value.status) &&
    Array.isArray(value.turns) &&
    value.turns.every(isTurn)
  );
}

async function readReply(
  response: Response,
  onProgress: () => void,
  updateText: (delta: string) => void,
): Promise<Turn> {
  if (
    !response.body ||
    response.headers.get("content-type")?.split(";")[0] !== "text/event-stream"
  ) {
    throw new OutcomeUnknownError();
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let result: Turn | undefined;
  const parser = createParser({
    maxBufferSize: 2 << 20,
    onError(error) {
      if (error.type === "max-buffer-size-exceeded") throw error;
    },
    onEvent({ data }) {
      if (result) return;
      const value: unknown = JSON.parse(data);
      if (!isRecord(value)) throw new OutcomeUnknownError();
      if (value.type === "progress") onProgress();
      if (value.type === "text" && typeof value.delta === "string") updateText(value.delta);
      if (value.type === "unconfirmed") throw new OutcomeUnknownError();
      if (value.type === "result") {
        if (!isTurn(value.turn) || value.turn.status === "in_progress") {
          throw new OutcomeUnknownError();
        }
        result = value.turn;
      }
    },
  });
  try {
    while (!result) {
      const next = await reader.read();
      if (next.done) break;
      parser.feed(decoder.decode(next.value, { stream: true }));
    }
    if (!result) throw new OutcomeUnknownError();
    return result;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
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

function withActions(data: ConversationData): ConversationState {
  const { phase, conversation } = data;
  const canRefresh = phase !== "loading" && phase !== "sending" && phase !== "working";
  const status = conversation?.status;
  const canSend =
    canRefresh &&
    phase !== "unconfirmed" &&
    status !== "in_progress" &&
    status !== "waiting" &&
    status !== "requires_action";
  return { ...data, canSend, canRefresh };
}

/**
 * Create one store per signed-in user and conversation. Dispose it when either
 * changes. Aborting a view releases its fetch; execution may continue.
 */
export function createConversation(
  id: string,
  { csrfToken }: { csrfToken?: () => string } = {},
): ConversationStore {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) throw new Error("Invalid conversation ID");
  const path = "/api/norilu/conversations/" + id;
  const lifetime = new AbortController();
  const listeners = new Set<(state: ConversationState) => void>();
  const empty: ConversationData = { conversation: null, pendingText: "", phase: "idle" };
  let state = withActions(empty);
  const set = (next: ConversationData) => {
    if (lifetime.signal.aborted) return;
    const snapshot = withActions(next);
    state = snapshot;
    for (const listener of listeners) {
      if (state !== snapshot) break;
      listener(snapshot);
    }
  };
  const request = async (suffix: string, init: RequestInit = {}) => {
    lifetime.signal.throwIfAborted();
    const response = await fetch(path + suffix, {
      ...init,
      credentials: "same-origin",
      mode: "same-origin",
      redirect: "error",
      cache: "no-store",
      signal: lifetime.signal,
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      throw new ChatHTTPError(response.status);
    }
    return response;
  };
  const requireIdle = () => {
    lifetime.signal.throwIfAborted();
    if (!state.canRefresh) throw new Error("A conversation request is already active");
  };

  return {
    getSnapshot: () => state,
    subscribe(listener) {
      lifetime.signal.throwIfAborted();
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async refresh() {
      requireIdle();
      const recover = state.phase === "unconfirmed";
      let conversation: Conversation;
      try {
        set({ ...state, phase: "loading" });
        const response = await request("");
        const saved: unknown = await response.json();
        if (!isConversation(saved, id)) throw new Error("Invalid conversation snapshot");
        conversation = saved;
      } catch (error) {
        set({ ...state, phase: recover ? "unconfirmed" : "error" });
        throw error;
      }
      set({ conversation, pendingText: "", phase: "idle" });
    },
    async send(input) {
      input = input.trim();
      if (!input || input.length > 8000)
        throw new Error("Enter a message of 1 to 8,000 characters");
      requireIdle();
      if (!state.canSend) throw new Error("Check the current reply before sending another message");
      let turn: Turn;
      try {
        set({ ...state, pendingText: "", phase: "sending" });
        const requestHeaders = new Headers();
        if (csrfToken) requestHeaders.set("X-CSRF-Token", csrfToken());
        requestHeaders.set("Content-Type", "application/json");
        requestHeaders.set("Accept", "text/event-stream");
        const response = await request("/messages", {
          method: "POST",
          headers: requestHeaders,
          body: JSON.stringify({ input } satisfies components["schemas"]["Message"]),
        });
        turn = await readReply(
          response,
          () => set({ ...state, phase: "working" }),
          (delta) => set({ ...state, phase: "working", pendingText: state.pendingText + delta }),
        );
      } catch (error) {
        if (error instanceof ChatHTTPError && error.status < 500) {
          set({ ...state, pendingText: "", phase: "error" });
          throw error;
        }
        set({ ...state, pendingText: "", phase: "unconfirmed" });
        throw error instanceof OutcomeUnknownError
          ? error
          : new OutcomeUnknownError({ cause: error });
      }
      const conversation = state.conversation ?? { id, status: "idle", turns: [] };
      set({ conversation: replaceTurn(conversation, turn), pendingText: "", phase: "idle" });
    },
    dispose() {
      lifetime.abort();
      listeners.clear();
      state = { ...empty, canSend: false, canRefresh: false };
    },
  };
}
