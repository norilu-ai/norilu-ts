import { parseEventStream } from "./stream";
import {
  createServerTransport,
  NoriluError,
  parseConnectLinkId,
  parseCustomerSpaceId,
  parseThreadId,
} from "./transport";
import type {
  ApprovalList,
  ListApprovalsOptions,
  ConnectLink,
  CreateConnectLinkOptions,
  CreateThreadOptions,
  CreateTokenOptions,
  ListThreadsOptions,
  NoriluOptions,
  NoriluRunStream,
  ResumeRunOptions,
  RevokeConnectLinkOptions,
  RevokeConnectLinkResult,
  RevokeTokenOptions,
  RunResult,
  ScopedToken,
  SendMessageOptions,
  StartRunOptions,
  ThreadList,
  ThreadScope,
  ThreadSnapshot,
} from "./types";

export * from "./types";
export { NoriluError } from "./transport";

interface WireTokenResponse {
  token: string;
  token_id: string;
  expires_at: string;
  scope: ScopedToken["scope"];
}

function linkAbort(signal?: AbortSignal): AbortController {
  const controller = new AbortController();
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason);
    else signal.addEventListener("abort", () => controller.abort(signal.reason), { once: true });
  }
  return controller;
}

function scopeQuery(scope: ThreadScope & { cursor?: string }): string {
  const params = new URLSearchParams({ space: scope.space });
  if (scope.user !== undefined) params.set("user", scope.user);
  if (scope.cursor !== undefined) params.set("after", scope.cursor);
  return "?" + params.toString();
}

function scopeBody(scope: ThreadScope): { space: string; user?: string } {
  return scope.user === undefined
    ? { space: scope.space }
    : { space: scope.space, user: scope.user };
}

export class Norilu {
  private readonly transport;

  constructor(options: NoriluOptions = {}) {
    this.transport = createServerTransport(options);
  }

  private async resolveDecisionBody(threadId: string, options: ResumeRunOptions, stream: boolean) {
    let turnId = options.turnId;
    let decisions = options.decisions?.map((decision) => ({
      call_id: decision.callId,
      approve: decision.approve,
    }));

    if (decisions && options.approved !== undefined)
      throw new NoriluError(
        0,
        "invalid_resume_options",
        "Pass either decisions or approved, not both.",
      );

    if (!decisions) {
      if (options.approved === undefined)
        throw new NoriluError(
          0,
          "invalid_resume_options",
          "Pass decisions or approved when resuming a run.",
        );
      if (options.callId && turnId) {
        decisions = [{ call_id: options.callId, approve: options.approved }];
      } else {
        const snapshot = await this.threads.get(threadId, {
          space: options.space,
          user: options.user,
          signal: options.signal,
        });
        const pendingTurn = [...snapshot.turns]
          .reverse()
          .find((turn) => turn.status === "requires_action" && turn.result?.approvals.length);
        if (!pendingTurn || !pendingTurn.result)
          throw new NoriluError(
            409,
            "no_pending_approval",
            "No pending approval was found on thread " + threadId + ".",
          );
        turnId ??= pendingTurn.id;
        if (options.callId) {
          decisions = [{ call_id: options.callId, approve: options.approved }];
        } else {
          if (pendingTurn.result.approvals.length !== 1)
            throw new NoriluError(
              400,
              "ambiguous_approval",
              `Thread ${threadId} has ${pendingTurn.result.approvals.length} pending approvals; pass explicit decisions instead of approved.`,
            );
          decisions = [
            { call_id: pendingTurn.result.approvals[0].call_id, approve: options.approved },
          ];
        }
      }
    } else if (!turnId) {
      const snapshot = await this.threads.get(threadId, {
        space: options.space,
        user: options.user,
        signal: options.signal,
      });
      const pendingTurn = [...snapshot.turns]
        .reverse()
        .find((turn) => turn.status === "requires_action");
      if (!pendingTurn)
        throw new NoriluError(
          409,
          "no_pending_approval",
          "No pending approval turn was found on thread " + threadId + ".",
        );
      turnId = pendingTurn.id;
    }

    return {
      ...scopeBody(options),
      turn_id: turnId,
      ...(options.actor === undefined ? {} : { actor: options.actor }),
      ...(options.note === undefined ? {} : { note: options.note }),
      decisions,
      stream,
    };
  }

  readonly runs = {
    start: async (agentId: string, options: StartRunOptions): Promise<RunResult> => {
      const body: Record<string, unknown> = {
        ...scopeBody(options),
        agent_id: agentId,
        input: options.input,
        stream: false,
        idempotency_key: options.idempotencyKey ?? crypto.randomUUID(),
      };
      if (options.autoCreateSpace !== undefined) body.auto_create_space = options.autoCreateSpace;
      if (options.maxCostUsd !== undefined) body.max_cost_usd = options.maxCostUsd;
      return this.transport.json<RunResult>("/api/v1/runs", {
        method: "POST",
        body,
        signal: options.signal,
      });
    },

    stream: async (agentId: string, options: StartRunOptions): Promise<NoriluRunStream> => {
      const body: Record<string, unknown> = {
        ...scopeBody(options),
        agent_id: agentId,
        input: options.input,
        stream: true,
        idempotency_key: options.idempotencyKey ?? crypto.randomUUID(),
      };
      if (options.autoCreateSpace !== undefined) body.auto_create_space = options.autoCreateSpace;
      if (options.maxCostUsd !== undefined) body.max_cost_usd = options.maxCostUsd;
      const controller = linkAbort(options.signal);
      const response = await this.transport.request("/api/v1/runs", {
        method: "POST",
        body,
        accept: "text/event-stream",
        signal: controller.signal,
      });
      return parseEventStream(response, controller);
    },

    send: async (threadId: string, options: SendMessageOptions): Promise<RunResult> => {
      const id = parseThreadId(threadId);
      const body: Record<string, unknown> = {
        ...scopeBody(options),
        input: options.input,
        stream: false,
        idempotency_key: options.idempotencyKey ?? crypto.randomUUID(),
      };
      if (options.maxCostUsd !== undefined) body.max_cost_usd = options.maxCostUsd;
      return this.transport.json<RunResult>(`/api/v1/threads/${id}/messages`, {
        method: "POST",
        body,
        signal: options.signal,
      });
    },

    streamMessage: async (
      threadId: string,
      options: SendMessageOptions,
    ): Promise<NoriluRunStream> => {
      const id = parseThreadId(threadId);
      const body: Record<string, unknown> = {
        ...scopeBody(options),
        input: options.input,
        stream: true,
        idempotency_key: options.idempotencyKey ?? crypto.randomUUID(),
      };
      if (options.maxCostUsd !== undefined) body.max_cost_usd = options.maxCostUsd;
      const controller = linkAbort(options.signal);
      const response = await this.transport.request(`/api/v1/threads/${id}/messages`, {
        method: "POST",
        body,
        accept: "text/event-stream",
        signal: controller.signal,
      });
      return parseEventStream(response, controller);
    },

    resume: async (threadId: string, options: ResumeRunOptions): Promise<RunResult> => {
      const id = parseThreadId(threadId);
      const body = await this.resolveDecisionBody(id, options, false);
      return this.transport.json<RunResult>(`/api/v1/threads/${id}/decisions`, {
        method: "POST",
        body,
        signal: options.signal,
      });
    },

    streamResume: async (threadId: string, options: ResumeRunOptions): Promise<NoriluRunStream> => {
      const id = parseThreadId(threadId);
      const body = await this.resolveDecisionBody(id, options, true);
      const controller = linkAbort(options.signal);
      const response = await this.transport.request(`/api/v1/threads/${id}/decisions`, {
        method: "POST",
        body,
        accept: "text/event-stream",
        signal: controller.signal,
      });
      return parseEventStream(response, controller);
    },

    cancel: async (
      threadId: string,
      options: ThreadScope & { signal?: AbortSignal },
    ): Promise<void> => {
      const id = parseThreadId(threadId);
      await this.transport.request(`/api/v1/threads/${id}/cancel`, {
        method: "POST",
        body: scopeBody(options),
        signal: options.signal,
      });
    },
  };

  readonly threads = {
    create: async (agentId: string, options: CreateThreadOptions): Promise<ThreadSnapshot> => {
      const body: Record<string, unknown> = {
        ...scopeBody(options),
        agent_id: agentId,
        idempotency_key: options.idempotencyKey ?? crypto.randomUUID(),
      };
      if (options.autoCreateSpace !== undefined) body.auto_create_space = options.autoCreateSpace;
      return this.transport.json<ThreadSnapshot>("/api/v1/threads", {
        method: "POST",
        body,
        signal: options.signal,
      });
    },

    get: async (
      threadId: string,
      options: ThreadScope & { signal?: AbortSignal },
    ): Promise<ThreadSnapshot> => {
      const id = parseThreadId(threadId);
      return this.transport.json<ThreadSnapshot>(`/api/v1/threads/${id}${scopeQuery(options)}`, {
        signal: options.signal,
      });
    },

    list: async (options: ListThreadsOptions): Promise<ThreadList> => {
      return this.transport.json<ThreadList>(`/api/v1/threads${scopeQuery(options)}`, {
        signal: options.signal,
      });
    },
  };

  readonly approvals = {
    list: async (options: ListApprovalsOptions): Promise<ApprovalList> => {
      const query = new URLSearchParams({ space: options.space });
      if (options.user !== undefined) query.set("user", options.user);
      if (options.tier !== undefined) query.set("tier", options.tier);
      return this.transport.json<ApprovalList>("/api/v1/approvals?" + query, {
        signal: options.signal,
      });
    },
  };

  readonly tokens = {
    create: async (options: CreateTokenOptions): Promise<ScopedToken> => {
      if (!options.agent && !options.permissions?.includes("build"))
        throw new NoriluError(
          400,
          "agent_required",
          "An agent is required without build permission.",
        );
      const body: Record<string, unknown> = { space: options.space, user: options.user };
      if (options.agent !== undefined) body.agent_id = options.agent;
      if (options.buildPolicy !== undefined) body.build_policy = options.buildPolicy;
      if (options.permissions !== undefined) body.permissions = options.permissions;
      if (options.approvalTiers !== undefined) body.approval_tiers = options.approvalTiers;
      if (options.approvalTools !== undefined) body.approval_tools = options.approvalTools;
      if (options.actor !== undefined) body.actor = options.actor;
      if (options.allowedOrigins !== undefined) body.allowed_origins = options.allowedOrigins;
      if (options.ttlSeconds !== undefined) body.ttl_seconds = options.ttlSeconds;
      if (options.clientType !== undefined) body.client_type = options.clientType;
      if (options.appBundleId !== undefined) body.app_bundle_id = options.appBundleId;
      const result = await this.transport.json<WireTokenResponse>("/api/v1/tokens", {
        method: "POST",
        body,
        signal: options.signal,
      });
      return {
        token: result.token,
        tokenId: result.token_id,
        expiresAt: result.expires_at,
        expires_at: result.expires_at,
        scope: result.scope,
      };
    },

    revoke: async (options: RevokeTokenOptions): Promise<{ revoked: boolean }> => {
      const body =
        "tokenId" in options
          ? { token_id: options.tokenId }
          : { space: options.space, user: options.user };
      return this.transport.json<{ revoked: boolean }>("/api/v1/tokens/revoke", {
        method: "POST",
        body,
        signal: options.signal,
      });
    },
  };

  readonly connectLinks = {
    create: async (spaceId: string, options: CreateConnectLinkOptions): Promise<ConnectLink> => {
      const id = parseCustomerSpaceId(spaceId);
      const body: Record<string, unknown> = {
        provider: options.provider,
        returnUrl: options.returnUrl,
      };
      if (options.level !== undefined) body.level = options.level;
      return this.transport.json<ConnectLink>(`/api/v1/customer-spaces/${id}/connect-links`, {
        method: "POST",
        body,
        signal: options.signal,
      });
    },

    revoke: async (
      spaceId: string,
      linkId: string,
      options: RevokeConnectLinkOptions = {},
    ): Promise<RevokeConnectLinkResult> => {
      const id = parseCustomerSpaceId(spaceId);
      const link = parseConnectLinkId(linkId);
      return this.transport.json<RevokeConnectLinkResult>(
        `/api/v1/customer-spaces/${id}/connect-links/${link}`,
        {
          method: "DELETE",
          signal: options.signal,
        },
      );
    },
  };
}

export function createNoriluServer(options?: NoriluOptions): Norilu {
  return new Norilu(options);
}
