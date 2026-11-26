import type { NoriluOptions } from "./types";

export class NoriluError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfterSeconds?: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "NoriluError";
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readEnv(name: string): string | undefined {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return proc?.env?.[name];
}

export function parseThreadId(threadId: string): string {
  if (!/^thr_[a-f0-9-]{36}$/.test(threadId))
    throw new NoriluError(0, "invalid_thread_id", "Invalid Norilu thread ID: " + threadId);
  return threadId;
}

export function parseCustomerSpaceId(spaceId: string): string {
  if (!/^cs_[a-f0-9-]{36}$/.test(spaceId))
    throw new NoriluError(
      0,
      "invalid_customer_space_id",
      "Invalid Norilu customer space ID: " + spaceId,
    );
  return spaceId;
}

export function parseConnectLinkId(linkId: string): string {
  if (!/^cl_[a-f0-9-]{36}$/.test(linkId))
    throw new NoriluError(
      0,
      "invalid_connect_link_id",
      "Invalid Norilu connect link ID: " + linkId,
    );
  return linkId;
}

async function httpError(response: Response): Promise<NoriluError> {
  const value: unknown = await response.json().catch(() => null);
  const error = isRecord(value) && isRecord(value.error) ? value.error : {};
  const retry = response.headers.get("retry-after");
  const seconds =
    retry === null
      ? undefined
      : /^\d+$/.test(retry)
        ? Number(retry)
        : Math.max(0, Math.ceil((Date.parse(retry) - Date.now()) / 1000));
  return new NoriluError(
    response.status,
    typeof error.code === "string" ? error.code : "http_error",
    typeof error.message === "string" ? error.message : "Norilu returned HTTP " + response.status,
    Number.isFinite(seconds) ? seconds : undefined,
  );
}

export interface ServerTransport {
  request(
    path: string,
    init?: {
      method?: "GET" | "POST" | "DELETE";
      body?: unknown;
      accept?: string;
      signal?: AbortSignal;
    },
  ): Promise<Response>;
  json<T>(
    path: string,
    init?: {
      method?: "GET" | "POST" | "DELETE";
      body?: unknown;
      signal?: AbortSignal;
    },
  ): Promise<T>;
}

export function createServerTransport(options: NoriluOptions = {}): ServerTransport {
  const apiKey = options.apiKey ?? readEnv("NORILU_SECRET_KEY") ?? readEnv("NORILU_API_KEY");
  if (!apiKey || /\s/.test(apiKey))
    throw new NoriluError(
      0,
      "missing_api_key",
      "Provide apiKey or set NORILU_SECRET_KEY / NORILU_API_KEY.",
    );
  if (apiKey.startsWith("nrl_bt_"))
    throw new NoriluError(
      0,
      "invalid_api_key",
      "@norilu/server requires a workspace secret key (nrl_sk_...), not a browser token (nrl_bt_...).",
    );

  const rawBase = options.baseUrl ?? readEnv("NORILU_BASE_URL") ?? "https://app.norilu.com";
  const parsed = new URL(rawBase);
  if (
    parsed.search ||
    parsed.hash ||
    parsed.username ||
    parsed.password ||
    !["https:", "http:"].includes(parsed.protocol)
  )
    throw new NoriluError(0, "invalid_base_url", "Invalid Norilu baseUrl.");
  const baseUrl = parsed.href.replace(/\/$/, "");
  const fetcher = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs;

  async function request(
    path: string,
    init: {
      method?: "GET" | "POST" | "DELETE";
      body?: unknown;
      accept?: string;
      signal?: AbortSignal;
    } = {},
  ): Promise<Response> {
    const controller = new AbortController();
    const onAbort = () => controller.abort(init.signal?.reason);
    if (init.signal) {
      if (init.signal.aborted) controller.abort(init.signal.reason);
      else init.signal.addEventListener("abort", onAbort, { once: true });
    }
    const timer =
      timeoutMs !== undefined && timeoutMs > 0
        ? setTimeout(
            () => controller.abort(new NoriluError(408, "timeout", "Norilu request timed out.")),
            timeoutMs,
          )
        : undefined;

    try {
      const headers = new Headers();
      headers.set("Authorization", "Bearer " + apiKey);
      headers.set("Accept", init.accept ?? "application/json");
      let payload: string | undefined;
      if (init.body !== undefined) {
        headers.set("Content-Type", "application/json");
        payload = JSON.stringify(init.body);
      }
      const response = await fetcher(baseUrl + path, {
        method: init.method ?? "GET",
        headers,
        body: payload,
        signal: controller.signal,
      });
      if (!response.ok) throw await httpError(response);
      return response;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      init.signal?.removeEventListener("abort", onAbort);
    }
  }

  return {
    request,
    async json<T>(path: string, init = {}) {
      const response = await request(path, init);
      return (await response.json()) as T;
    },
  };
}
