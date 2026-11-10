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
  /** Trusted application adapter URL or same-origin path prefix. Defaults to the page origin. */
  baseURL?: string;
  /** Defaults to same-origin. Use include only for a trusted credentialed CORS adapter. */
  credentials?: RequestCredentials;
  csrfToken?: () => string;
}

export class ChatHTTPError extends ChatTransportError {
  constructor(
    readonly status: number,
    readonly code?: string,
    /** Delay in seconds, when supplied by the application. */
    readonly retryAfter?: number,
  ) {
    super("The application returned HTTP " + status, status >= 400 && status < 500);
  }
}

function adapterURL(baseURL: string): { prefix: string; mode: RequestMode } {
  if (!baseURL) return { prefix: "", mode: "same-origin" };
  if (/[\u0000-\u0020\u007f\\?#]/u.test(baseURL) || baseURL.startsWith("//")) {
    throw new Error("Invalid application adapter base URL");
  }
  const relative = baseURL.startsWith("/");
  if (!relative && !/^https?:\/\//i.test(baseURL)) {
    throw new Error("Use an absolute URL or a same-origin path for the application adapter");
  }
  const url = new URL(baseURL, relative ? "https://norilu.invalid" : undefined);
  const loopback = url.hostname === "localhost" || url.hostname === "[::1]" || /^127(?:\.\d{1,3}){3}$/.test(url.hostname);
  if (url.username || url.password || (url.protocol !== "https:" && !loopback)) {
    throw new Error("The application adapter requires HTTPS or a loopback address, without credentials");
  }
  const path = url.pathname.replace(/\/+$/, "");
  if (relative && path.startsWith("//")) throw new Error("Invalid application adapter base URL");
  return {
    prefix: relative ? path : url.origin + path,
    mode: relative || url.origin === globalThis.location?.origin ? "same-origin" : "cors",
  };
}

async function rateLimit(response: Response): Promise<ChatHTTPError> {
  const header = response.headers.get("retry-after");
  const seconds = header !== null && /^\d+$/.test(header) ? Number(header) : NaN;
  let code: string | undefined;
  if (response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() === "application/json") {
    const value: unknown = (await response.json().catch(() => null))?.error?.code;
    if (typeof value === "string" && /^[a-z][a-z0-9_]{0,63}$/.test(value)) code = value;
  } else {
    void response.body?.cancel().catch(() => {});
  }
  return new ChatHTTPError(429, code, Number.isSafeInteger(seconds) ? seconds : undefined);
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

/** Talks to the signed-in application's chat routes. */
export function createHTTPTransport({
  baseURL = "",
  credentials = "same-origin",
  csrfToken,
}: HTTPTransportOptions = {}): ChatTransport {
  const { prefix, mode } = adapterURL(baseURL);
  async function request(id: string, suffix: string, init: RequestInit): Promise<Response> {
    const response = await fetch(prefix + "/api/norilu/conversations/" + encodeURIComponent(id) + suffix, {
      ...init,
      credentials,
      mode,
      redirect: "error",
      cache: "no-store",
    });
    if (!response.ok) {
      if (response.status === 429) throw await rateLimit(response);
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
