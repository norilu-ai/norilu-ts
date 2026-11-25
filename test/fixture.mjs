import { createServer } from "node:http";
import { once } from "node:events";
import { setImmediate } from "node:timers/promises";
export const agentId = "def_billing";
export const summary = {
  id: "thr_11111111-1111-1111-1111-111111111111",
  agent_id: agentId,
  space: "cs_acme",
  user: "usr_1",
  version: 1,
  created_at: "2026-01-01T12:00:00.000Z",
};
export const snapshot = (turns = [], status = "idle", extra = {}) => ({
  ...summary,
  can_approve: true,
  session: { id: "sess_private", created_at: 1, status },
  turns,
  ...extra,
});
export const usage = { requests: 1, input_tokens: 5, output_tokens: 3, total_tokens: 8 };
export const result = (extra = {}) => ({
  can_approve: true,
  id: "turn_1",
  session_id: "sess_private",
  status: "completed",
  output: "Saved reply",
  items: [],
  approvals: [],
  usage,
  ...extra,
});
export const saved = (value = result(), extra = {}) => ({
  id: value.id,
  session_id: value.session_id,
  created_at: 1,
  status: value.status,
  input: { type: "message", input: "Hello", stream: true },
  result: value,
  error: null,
  activity: [],
  ...extra,
});
export const activity = (phase, time, extra = {}) => ({
  id: "activity_" + phase,
  session_id: "sess_private",
  turn_id: "turn_1",
  tool_call_id: "call_1",
  tool_name: "lookup_invoice",
  phase,
  created_at: time,
  detail: "",
  truncated: false,
  ...extra,
});
export const ui = {
  format: "norilu.ui.v2",
  design_system_id: "ds_example",
  design_system_version: 1,
  summary: "Invoice summary",
  ui: 'root = Text("Invoice")',
};
export const artifact = {
  id: "out_11111111-1111-1111-1111-111111111111",
  revision: 1,
  title: "Invoice",
  session_id: "sess_private",
  turn_id: "turn_1",
  created_at: 1,
  entrypoint: "invoice.txt",
  preview: null,
  files: [{ path: "invoice.txt", bytes: 7, media_type: "text/plain", sha256: "a".repeat(64) }],
};
export function json(response, value, status = 200, headers = {}) {
  response.writeHead(status, { "Content-Type": "application/json", ...headers });
  response.end(JSON.stringify(value));
}
export function error(response, code, status = 401, headers = {}) {
  json(response, { error: { code, message: code + " detail" } }, status, headers);
}
export async function events(response, values, { fragmented = false, incomplete = false } = {}) {
  response.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8" });
  const frames =
    ": keepalive\r\n\r\n" +
    values
      .map((event) => "event: " + event.type + "\r\ndata: " + JSON.stringify(event) + "\r\n\r\n")
      .join("");
  if (fragmented) {
    for (const byte of Buffer.from(frames)) {
      if (response.destroyed) break;
      response.write(Buffer.from([byte]));
      await setImmediate();
    }
  } else response.write(frames);
  if (incomplete) response.destroy();
  else response.end();
}
export async function fixture(t, handler) {
  const requests = [];
  const server = createServer(async (request, response) => {
    try {
      const bytes = [];
      for await (const chunk of request) bytes.push(chunk);
      const body = Buffer.concat(bytes);
      const item = {
        path: request.url.replace("/api/embed/v1", ""),
        method: request.method,
        headers: request.headers,
        bytes: body,
        body:
          body.length && request.headers["content-type"]?.includes("application/json")
            ? JSON.parse(body)
            : null,
      };
      requests.push(item);
      await handler(item, response);
    } catch (cause) {
      response.destroy(cause);
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return { baseUrl: "http://127.0.0.1:" + server.address().port, requests };
}
