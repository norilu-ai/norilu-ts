/** Generated from browser-v1.openapi.json; run npm run generate:contract. */
export interface paths {
  "/api/embed/v1/agents": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List accessible agents */
    get: operations["listAgents"];
    put?: never;
    /**
     * Create and explicitly activate a customer agent
     * @description Requires build. Scope and build policy come from the token. Explicit activation does not imply evaluated readiness.
     */
    post: operations["createAgent"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/embed/v1/agents/draft": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Draft a customer agent for review
     * @description Requires build. Returns an unpersisted draft constrained by the token's tool policy.
     */
    post: operations["draftAgent"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/embed/v1/agents/{agentId}": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Delete a customer agent */
    delete: operations["deleteAgent"];
    options?: never;
    head?: never;
    /** Update a customer agent */
    patch: operations["updateAgent"];
    trace?: never;
  };
  "/api/embed/v1/approvals": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List authorized pending approvals across the token customer space */
    get: operations["listApprovals"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/embed/v1/threads": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List the token subject's threads */
    get: operations["listThreads"];
    put?: never;
    /**
     * Create a private thread
     * @description Space and user come from the token. Choose an accessible agent_id, or use the token-bound agent. Requires run.
     */
    post: operations["createThread"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/embed/v1/threads/{threadId}": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Read a redacted private thread */
    get: operations["getThread"];
    put?: never;
    post?: never;
    /** Delete a private thread */
    delete: operations["deleteThread"];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/embed/v1/threads/{threadId}/messages": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Send a retry-safe message
     * @description Requires run. file_ids identify immutable files uploaded to this thread. Same key with changed content conflicts.
     */
    post: operations["sendMessage"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/embed/v1/threads/{threadId}/decisions": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Decide exact pending tool calls
     * @description Requires approve. Binds the reviewed turn and complete decision set. Browser approval authority expires within 15 minutes of the pending turn.
     */
    post: operations["decide"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/embed/v1/threads/{threadId}/cancel": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Cancel execution */
    post: operations["cancel"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/embed/v1/threads/{threadId}/files": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Upload private immutable bytes
     * @description Requires upload; set X-Norilu-File-Name to the percent-encoded file name. Nonempty files up to 20 MiB.
     */
    post: operations["uploadFile"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/embed/v1/threads/{threadId}/artifacts/{artifactId}": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Download a thread artifact */
    get: operations["downloadArtifact"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/embed/v1/threads/{threadId}/operations/{requestKey}": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Inspect a previously accepted client request
     * @description Uses the original caller key and operation kind. A missing engine turn is unknown, never proof that an external effect did not occur.
     */
    get: operations["inspectOperation"];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/api/embed/v1/threads/{threadId}/issues": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Report an issue privately
     * @description Requires feedback. The response never contains owner review controls or evidence.
     */
    post: operations["reportIssue"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
}
export type webhooks = Record<string, never>;
export interface components {
  schemas: {
    EmbedAgent: {
      name: string;
      description?: string;
      instructions: string;
      /** @default [] */
      tools: string[];
      /** @default [] */
      approvalRequiredTools: string[];
      id: string;
      version: number;
      /** @enum {string} */
      scope: "workspace" | "space";
    };
    EmbedAgentList: {
      data: components["schemas"]["EmbedAgent"][];
    };
    EmbedAgentDraftRequest: {
      goal: string;
      current?: {
        name?: string;
        description?: string;
        instructions?: string;
        tools?: string[];
        approvalRequiredTools?: string[];
      };
    };
    EmbedAgentInput: {
      name: string;
      description?: string;
      instructions: string;
      /** @default [] */
      tools: string[];
      /** @default [] */
      approvalRequiredTools: string[];
    };
    EmbedAgentUpdate: {
      name?: string;
      description?: string;
      instructions?: string;
      tools?: string[];
      approvalRequiredTools?: string[];
    };
    PendingApprovalQueue: {
      data: {
        thread_id: string;
        turn_id: string;
        space: string;
        user: string | null;
        agent_id: string;
        created_at: number;
        approvals: {
          call_id: string;
          name: string;
          arguments: string | null;
          tier: string;
          can_approve: boolean;
        }[];
      }[];
    };
    EmbedOperationReceipt: {
      request_key: string;
      /** @enum {string} */
      kind: "message" | "approval";
      turn_id: string | null;
      /** @enum {string} */
      status: "unknown" | "in_progress" | "completed" | "requires_action" | "failed" | "cancelled";
    };
    EmbedEvent:
      | {
          /** @constant */
          type: "turn.started";
          turn_id: string;
          session_id: string;
        }
      | {
          /** @constant */
          type: "tool.activity";
          activity: {
            id: string;
            session_id: string;
            turn_id: string;
            tool_call_id: string;
            tool_name: string;
            /** @constant */
            kind?: "specialist";
            /** @enum {string} */
            runtime?: "mcp" | "vault" | "sandbox";
            response_index?: number;
            created_at: number;
            /** @enum {string} */
            phase: "started" | "returned" | "result" | "failed" | "interrupted";
            /** @constant */
            detail: "";
            truncated: boolean;
          };
        }
      | {
          /** @constant */
          type: "output_text.delta";
          delta: string;
        }
      | {
          /** @constant */
          type: "output_json.delta";
          delta: string;
          response_index: number;
        }
      | {
          /** @constant */
          type: "output_ui.preview";
          value: {
            /** @constant */
            format: "norilu.ui.v2";
            design_system_id: string;
            design_system_version: number;
            summary: string;
            ui: string;
          };
          response_index: number;
        }
      | {
          /** @constant */
          type: "turn.completed";
          turn: components["schemas"]["EmbedTurnResult"];
        }
      | {
          /** @constant */
          type: "turn.requires_action";
          turn: components["schemas"]["EmbedTurnResult"];
        }
      | {
          /** @constant */
          type: "turn.failed";
          turn_id: string;
          usage?: {
            /** @enum {string} */
            status: "complete" | "incomplete" | "unknown";
            requests: number | null;
            reported_requests: number;
            unknown_requests: number | null;
            input_tokens: number | null;
            output_tokens: number | null;
            total_tokens: number | null;
            reported_input_tokens: number;
            reported_output_tokens: number;
          };
          error: {
            code: string;
            message: string;
          };
        }
      | {
          /** @constant */
          type: "turn.cancelled";
          turn_id: string;
          usage?: {
            /** @enum {string} */
            status: "complete" | "incomplete" | "unknown";
            requests: number | null;
            reported_requests: number;
            unknown_requests: number | null;
            input_tokens: number | null;
            output_tokens: number | null;
            total_tokens: number | null;
            reported_input_tokens: number;
            reported_output_tokens: number;
          };
          error: {
            code: string;
            message: string;
          };
        };
    EmbedThreadSnapshot: {
      id: string;
      space: string;
      user: string;
      agent_id: string;
      version: number;
      /** Format: date-time */
      created_at: string;
      can_approve: boolean;
      session: {
        id: string;
        /** @enum {string} */
        status: "idle" | "in_progress" | "requires_action" | "failed" | "cancelled";
        created_at: number;
        recovery?: {
          turn_id: string;
          /** @enum {string} */
          status: "interrupted" | "waiting" | "blocked";
        };
      };
      turns: {
        id: string;
        session_id: string;
        created_at: number;
        /** @enum {string} */
        status: "in_progress" | "completed" | "requires_action" | "failed" | "cancelled";
        error: {
          code: string;
          message: string;
        } | null;
        input:
          | {
              /** @constant */
              type: "message";
              input: string;
              file_ids?: string[];
            }
          | {
              /** @constant */
              type: "approval";
              decisions: {
                call_id: string;
                approve: boolean;
              }[];
              resolved_by?: {
                actor: {
                  id: string;
                  role?: string;
                  /** Format: email */
                  email?: string;
                };
                note?: string;
              };
            };
        result: components["schemas"]["EmbedTurnResult"] | null;
        activity: {
          id: string;
          session_id: string;
          turn_id: string;
          tool_call_id: string;
          tool_name: string;
          /** @constant */
          kind?: "specialist";
          /** @enum {string} */
          runtime?: "mcp" | "vault" | "sandbox";
          response_index?: number;
          created_at: number;
          /** @enum {string} */
          phase: "started" | "returned" | "result" | "failed" | "interrupted";
          /** @constant */
          detail: "";
          truncated: boolean;
        }[];
      }[];
      artifacts?: components["schemas"]["Output"][];
    };
    EmbedThreadPage: {
      data: {
        id: string;
        space: string;
        user: string;
        agent_id: string;
        version: number;
        /** Format: date-time */
        created_at: string;
      }[];
      next_cursor: string | null;
    };
    EmbedTurnResult: {
      id: string;
      session_id: string;
      /** @enum {string} */
      status: "completed" | "requires_action";
      output:
        | string
        | {
            [key: string]:
              | string
              | number
              | boolean
              | null
              | (
                  | string
                  | number
                  | boolean
                  | null
                  | (unknown | null)[]
                  | {
                      [key: string]: unknown;
                    }
                )[]
              | {
                  [key: string]:
                    | string
                    | number
                    | boolean
                    | null
                    | (unknown | null)[]
                    | {
                        [key: string]: unknown;
                      };
                };
          }
        | null;
      items: unknown[];
      approvals: {
        call_id: string;
        name: string;
        arguments: string | null;
        tier: string;
        can_approve: boolean;
      }[];
      resolved_by?: {
        actor: {
          id: string;
          role?: string;
          /** Format: email */
          email?: string;
        };
        note?: string;
      };
      usage:
        | {
            /** @enum {string} */
            status: "complete" | "incomplete" | "unknown";
            requests: number | null;
            reported_requests: number;
            unknown_requests: number | null;
            input_tokens: number | null;
            output_tokens: number | null;
            total_tokens: number | null;
            reported_input_tokens: number;
            reported_output_tokens: number;
          }
        | {
            requests: number;
            input_tokens: number;
            output_tokens: number;
            total_tokens: number;
          };
      can_approve: boolean;
      artifacts?: components["schemas"]["Output"][];
    };
    Output: {
      application?: {
        /** @enum {string} */
        profile: "worker-http-v1" | "linux-http-v1";
        /** @default null */
        linux: {
          entrypoint: string;
          /** @enum {string} */
          runtime: "node" | "python3";
          /** @enum {string} */
          mode: "server" | "fetch";
        } | null;
        entrypoint: string;
        modules: {
          path: string;
          /** @enum {string} */
          type: "esm" | "commonjs" | "text" | "json" | "wasm" | "binary";
        }[];
        assets: string | null;
        sources: string[];
        /** @enum {string} */
        data: "none" | "key_value";
        policy: {
          version: string;
          compatibility_date: string;
          compatibility_flags: string[];
          cpu_ms: number;
          wall_ms: number;
          subrequests: number;
          request_bytes: number;
          response_bytes: number;
          module_bytes: number;
          data_bytes: number;
          requests: number;
          budget_usd: number;
          /** @default null */
          linux: {
            identity: {
              provider: string;
              runtime: string;
              /** @enum {string} */
              isolation: "trusted_local" | "enforced";
              /** @enum {string} */
              network: "none" | "unenforced";
              /** @enum {string} */
              compute_cost: "local_unbilled" | "reserved_upper_bound";
            };
            cpu_seconds: number;
            memory_mb: number;
            wall_ms: number;
            usd_per_second: number;
          } | null;
          pricing: {
            version: string;
            worker_day_usd: number;
            request_usd: number;
            cpu_ms_usd: number;
            /** @enum {string} */
            accounting: "local_unbilled" | "reserved_upper_bound";
          };
        };
        execution: {
          /** @enum {string} */
          backend: "worker" | "linux";
          /** @enum {string} */
          reason: "worker_compatible" | "linux_required" | "worker_unavailable";
        } | null;
      };
      /** @constant */
      purpose?: "attachment";
      id: string;
      revision: number;
      title: string;
      session_id: string;
      turn_id: string;
      created_at: number;
      entrypoint: string;
      preview: string | null;
      files: {
        path: string;
        bytes: number;
        media_type: string;
        sha256: string;
      }[];
    };
    EmbedMessage: {
      input: string;
      idempotency_key: string;
      /** @default true */
      stream: boolean;
      /** @default [] */
      file_ids: string[];
    };
    EmbedDecision: {
      note?: string;
      turn_id: string;
      decisions: {
        call_id: string;
        approve: boolean;
      }[];
      idempotency_key: string;
      /** @default true */
      stream: boolean;
    };
    EmbedIssue: {
      turn_id: string;
      reason: string;
      expected_behavior?: string;
      idempotency_key: string;
    };
    AgentApiError: {
      error: {
        code: string;
        message: string;
      };
    };
    EmbedStreamFrame: {
      event: string;
      data: string;
    };
  };
  responses: never;
  parameters: never;
  requestBodies: never;
  headers: never;
  pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
  listAgents: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description OK */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["EmbedAgentList"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
    };
  };
  createAgent: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["EmbedAgentInput"];
      };
    };
    responses: {
      /** @description OK */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["EmbedAgent"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
    };
  };
  draftAgent: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["EmbedAgentDraftRequest"];
      };
    };
    responses: {
      /** @description OK */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["EmbedAgentInput"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
    };
  };
  deleteAgent: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        agentId: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description OK */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": unknown | unknown;
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
    };
  };
  updateAgent: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        agentId: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["EmbedAgentUpdate"];
      };
    };
    responses: {
      /** @description OK */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["EmbedAgent"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
    };
  };
  listApprovals: {
    parameters: {
      query?: {
        tier?: string;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description OK */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["PendingApprovalQueue"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
    };
  };
  listThreads: {
    parameters: {
      query?: {
        after?: string;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description OK */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["EmbedThreadPage"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
    };
  };
  createThread: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          agent_id?: string;
          idempotency_key: string;
        };
      };
    };
    responses: {
      /** @description OK */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["EmbedThreadSnapshot"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
    };
  };
  getThread: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        threadId: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description OK */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["EmbedThreadSnapshot"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
    };
  };
  deleteThread: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        threadId: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description OK */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": unknown | unknown;
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
    };
  };
  sendMessage: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        threadId: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["EmbedMessage"];
      };
    };
    responses: {
      /** @description OK */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["EmbedTurnResult"];
          /** @description Canonical public Norilu events and error control frames; data matches EmbedEvent or AgentApiError. Read the saved thread after disconnects. No event replay cursor. */
          "text/event-stream": unknown;
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
    };
  };
  decide: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        threadId: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["EmbedDecision"];
      };
    };
    responses: {
      /** @description OK */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["EmbedTurnResult"];
          /** @description Canonical public Norilu events and error control frames; data matches EmbedEvent or AgentApiError. Read the saved thread after disconnects. No event replay cursor. */
          "text/event-stream": unknown;
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
    };
  };
  cancel: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        threadId: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": Record<string, never>;
      };
    };
    responses: {
      /** @description OK */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": {
            id: string;
            cancelling: boolean;
          };
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
    };
  };
  uploadFile: {
    parameters: {
      query?: never;
      header: {
        "x-norilu-file-name": string;
      };
      path: {
        threadId: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/octet-stream": string;
      };
    };
    responses: {
      /** @description OK */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["Output"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
    };
  };
  downloadArtifact: {
    parameters: {
      query?: {
        path?: string;
      };
      header?: never;
      path: {
        threadId: string;
        artifactId: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Private immutable file bytes, reauthorized while streaming. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/octet-stream": string;
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
    };
  };
  inspectOperation: {
    parameters: {
      query: {
        kind: "message" | "approval";
      };
      header?: never;
      path: {
        threadId: string;
        requestKey: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description OK */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["EmbedOperationReceipt"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
    };
  };
  reportIssue: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        threadId: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": components["schemas"]["EmbedIssue"];
      };
    };
    responses: {
      /** @description OK */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": {
            /** @constant */
            saved: true;
          };
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
      /** @description The client request, authority or runtime is unavailable. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": components["schemas"]["AgentApiError"];
        };
      };
    };
  };
}
