import { ChatTransportError, type ChatTransport } from "@norilu/core";
import {
  decodeChatEvent,
  decodeConversation,
  type ChatUpdate,
  type Message,
  type Turn,
} from "@norilu/protocol";
import { createParser } from "eventsource-parser";

export interface HTTPTransportOptions {
  csrfToken?: () => string;
}

export class ChatHTTPError extends ChatTransportError {
  constructor(readonly status: number) {
    super("The application returned HTTP " + status, status >= 400 && status < 500);
  }
}

async function readReply(response: Response, onUpdate: (event: ChatUpdate) => void): Promise<Turn> {
  if (
    !response.body ||
    response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "text/event-stream"
  ) {
    void response.body?.cancel().catch(() => {});
    throw new Error("Expected a chat event stream");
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
      const event = decodeChatEvent(JSON.parse(data));
      if (!event) return;
      if (event.type === "unconfirmed") throw new Error("The application could not confirm the reply");
      if (event.type === "result") result = event.turn;
      else onUpdate(event);
    },
  });

  try {
    while (!result) {
      const next = await reader.read();
      if (next.done) break;
      parser.feed(decoder.decode(next.value, { stream: true }));
    }
    if (!result) throw new Error("The chat stream ended before a result");
    return result;
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

/** Talks to the signed-in application's same-origin chat routes. */
export function createHTTPTransport({ csrfToken }: HTTPTransportOptions = {}): ChatTransport {
  async function request(id: string, suffix: string, init: RequestInit): Promise<Response> {
    const response = await fetch("/api/norilu/conversations/" + encodeURIComponent(id) + suffix, {
      ...init,
      credentials: "same-origin",
      mode: "same-origin",
      redirect: "error",
      cache: "no-store",
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      throw new ChatHTTPError(response.status);
    }
    return response;
  }

  return {
    async read(id, signal) {
      const response = await request(id, "", { signal });
      return decodeConversation(await response.json(), id);
    },
    async send(id, input, onUpdate, signal) {
      const headers = new Headers({
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      });
      if (csrfToken) headers.set("X-CSRF-Token", csrfToken());
      const response = await request(id, "/messages", {
        method: "POST",
        headers,
        body: JSON.stringify({ input } satisfies Message),
        signal,
      });
      return readReply(response, onUpdate);
    },
  };
}
