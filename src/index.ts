import type { components } from "@norilu/client/contract";
import { createParser } from "eventsource-parser";

export type Conversation = components["schemas"]["Conversation"];
export type Turn = components["schemas"]["Turn"];

export interface ConversationState {
  readonly conversation: Conversation | null;
  readonly pendingText: string;
  readonly phase: "idle" | "loading" | "sending" | "working" | "unconfirmed" | "error";
}

export interface ConversationStore {
  getSnapshot(): ConversationState;
  subscribe(listener: () => void): () => void;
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
  const listeners = new Set<() => void>();
  const empty: ConversationState = { conversation: null, pendingText: "", phase: "idle" };
  let state = empty;
  let busy = false;
  const set = (next: ConversationState) => {
    if (lifetime.signal.aborted) return;
    state = next;
    listeners.forEach((listener) => listener());
  };
  const request = async (suffix: string, init: RequestInit = {}) => {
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
  const begin = () => {
    lifetime.signal.throwIfAborted();
    if (busy) throw new Error("A conversation request is already active");
    busy = true;
  };

  return {
    getSnapshot: () => state,
    subscribe(listener) {
      lifetime.signal.throwIfAborted();
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async refresh() {
      begin();
      const recover = state.phase === "unconfirmed";
      try {
        set({ ...state, phase: "loading" });
        const response = await request("");
        const conversation: unknown = await response.json();
        if (!isConversation(conversation, id)) throw new Error("Invalid conversation snapshot");
        set({ conversation, pendingText: "", phase: "idle" });
      } catch (error) {
        set({ ...state, phase: recover ? "unconfirmed" : "error" });
        throw error;
      } finally {
        busy = false;
      }
    },
    async send(input) {
      input = input.trim();
      if (!input || input.length > 8000)
        throw new Error("Enter a message of 1 to 8,000 characters");
      if (
        state.phase === "unconfirmed" ||
        state.conversation?.status === "in_progress" ||
        state.conversation?.status === "waiting" ||
        state.conversation?.status === "requires_action"
      ) {
        throw new Error("Check the current reply before sending another message");
      }
      begin();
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
        const turn = await readReply(
          response,
          () => set({ ...state, phase: "working" }),
          (delta) => set({ ...state, phase: "working", pendingText: state.pendingText + delta }),
        );
        const conversation = state.conversation ?? { id, status: "idle", turns: [] };
        set({ conversation: replaceTurn(conversation, turn), pendingText: "", phase: "idle" });
      } catch (error) {
        if (error instanceof ChatHTTPError && error.status < 500) {
          set({ ...state, pendingText: "", phase: "error" });
          throw error;
        }
        set({ ...state, pendingText: "", phase: "unconfirmed" });
        throw error instanceof OutcomeUnknownError
          ? error
          : new OutcomeUnknownError({ cause: error });
      } finally {
        busy = false;
      }
    },
    dispose() {
      lifetime.abort();
      listeners.clear();
      state = empty;
    },
  };
}
