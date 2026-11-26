import { createParser } from "eventsource-parser";
import { NoriluError, isRecord } from "./transport";
import type { NoriluRunStream, NoriluStreamEvent } from "./types";

export function parseEventStream(response: Response, controller: AbortController): NoriluRunStream {
  const threadId = response.headers.get("x-norilu-thread-id");
  const body = response.body;
  if (!body)
    throw new NoriluError(0, "invalid_stream", "Norilu returned an empty event stream body.");

  async function* iterate(): AsyncGenerator<NoriluStreamEvent, void, undefined> {
    const reader = body!.getReader();
    const decoder = new TextDecoder();
    const queue: NoriluStreamEvent[] = [];
    const parser = createParser({
      onEvent(message) {
        if (!message.data) return;
        let parsed: unknown;
        try {
          parsed = JSON.parse(message.data);
        } catch {
          throw new NoriluError(
            0,
            "invalid_stream_event",
            "Norilu returned non-JSON SSE event data.",
          );
        }
        if (!isRecord(parsed))
          throw new NoriluError(0, "invalid_stream_event", "Norilu SSE event must be an object.");
        const type =
          typeof parsed.type === "string"
            ? parsed.type
            : typeof message.event === "string" && message.event.length > 0
              ? message.event
              : "message";
        queue.push({ ...parsed, type } as NoriluStreamEvent);
      },
    });

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          parser.feed(decoder.decode());
          while (queue.length > 0) yield queue.shift()!;
          break;
        }
        parser.feed(decoder.decode(value, { stream: true }));
        while (queue.length > 0) yield queue.shift()!;
      }
    } finally {
      reader.releaseLock();
    }
  }

  return {
    threadId,
    abort() {
      controller.abort();
    },
    [Symbol.asyncIterator]() {
      return iterate();
    },
  };
}
