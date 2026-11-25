export class NoriluClientError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfterSeconds?: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "NoriluClientError";
  }
}

export type ClientToken =
  | string
  | { token: string; expiresAt?: string | number; expires_at?: string | number };
export interface ClientOptions {
  getToken(): Promise<ClientToken>;
  baseUrl?: string;
  transport?: typeof fetch;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function httpError(response: Response) {
  const value: unknown = await response.json().catch(() => null);
  const error = isRecord(value) && isRecord(value.error) ? value.error : {};
  const retry = response.headers.get("retry-after");
  const seconds =
    retry === null
      ? undefined
      : /^\d+$/.test(retry)
        ? Number(retry)
        : Math.max(0, Math.ceil((Date.parse(retry) - Date.now()) / 1000));
  return new NoriluClientError(
    response.status,
    typeof error.code === "string" ? error.code : "http_error",
    typeof error.message === "string" ? error.message : "Norilu returned HTTP " + response.status,
    Number.isFinite(seconds) ? seconds : undefined,
  );
}

export interface Transport {
  readonly signal: AbortSignal;
  request(path: string, init?: RequestInit): Promise<Response>;
  dispose(): void;
  revoke(): void;
  assertActive(): void;
}
export function createTransport(options: ClientOptions): Transport {
  const base = new URL(options.baseUrl ?? "https://app.norilu.com");
  if (
    base.search ||
    base.hash ||
    base.username ||
    base.password ||
    !["https:", "http:"].includes(base.protocol)
  )
    throw new Error("Invalid Norilu baseUrl");
  const baseUrl = base.href.replace(/\/$/, "");
  const fetcher = options.transport ?? globalThis.fetch;
  const lifetime = new AbortController();
  let cached: { token: string; expiresAt?: number } | undefined;
  let pending: Promise<{ token: string; expiresAt?: number }> | undefined;
  let revoked = false;
  const assertActive = () => {
    lifetime.signal.throwIfAborted();
    if (revoked)
      throw new NoriluClientError(
        401,
        "token_revoked",
        "This client token was revoked. Create a new client after authenticating again.",
      );
  };
  const token = async () => {
    assertActive();
    if (cached && (cached.expiresAt === undefined || cached.expiresAt > Date.now() + 30_000))
      return cached.token;
    pending ??= options.getToken().then((value) => {
      const credential = typeof value === "string" ? value : value.token;
      if (
        typeof credential !== "string" ||
        !credential.startsWith("nrl_bt_") ||
        /\s/.test(credential)
      )
        throw new NoriluClientError(
          0,
          "invalid_client_token",
          "getToken must return a scoped nrl_bt_ browser token.",
        );
      const expiry = typeof value === "string" ? undefined : (value.expiresAt ?? value.expires_at);
      const expiresAt =
        typeof expiry === "number" ? expiry : expiry === undefined ? undefined : Date.parse(expiry);
      if (expiresAt !== undefined && (!Number.isFinite(expiresAt) || expiresAt <= Date.now()))
        throw new NoriluClientError(401, "token_expired", "getToken returned an expired token.");
      lifetime.signal.throwIfAborted();
      return { token: credential, expiresAt };
    });
    const current = pending;
    try {
      const next = await current;
      assertActive();
      cached = next;
      return next.token;
    } finally {
      if (pending === current) pending = undefined;
    }
  };
  return {
    signal: lifetime.signal,
    assertActive,
    async request(path: string, init: RequestInit = {}) {
      for (let attempt = 0; attempt < 2; attempt++) {
        const credential = await token();
        const headers = new Headers(init.headers);
        headers.set("Authorization", "Bearer " + credential);
        const signal = init.signal
          ? AbortSignal.any([lifetime.signal, init.signal])
          : lifetime.signal;
        assertActive();
        const response = await fetcher(baseUrl + "/api/embed/v1" + path, {
          ...init,
          headers,
          signal,
          credentials: "omit",
          redirect: "error",
          cache: "no-store",
        });
        assertActive();
        if (response.ok) return response;
        const error = await httpError(response);
        if (error.status === 401 && error.code === "token_revoked") {
          revoked = true;
          cached = undefined;
        }
        // Rejected authentication proves the write was not accepted. Network failures are never retried.
        if (attempt === 0 && error.status === 401 && error.code === "token_expired") {
          if (cached?.token === credential) cached = undefined;
          continue;
        }
        throw error;
      }
      throw new Error("Unreachable authentication retry");
    },
    revoke() {
      revoked = true;
      cached = undefined;
    },
    dispose() {
      cached = undefined;
      revoked = true;
      lifetime.abort();
    },
  };
}
export const jsonRequest = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json", Accept: "application/json" },
  body: JSON.stringify(body),
});
