import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { NoriluClientError, type Decision, type PendingApproval } from "@norilu/client";
import { useNorilu } from "./provider";

export interface UsePendingApprovalsOptions {
  tier?: string;
}
export interface UsePendingApprovalsResult {
  approvals: PendingApproval[];
  loading: boolean;
  resolving: string | null;
  error: Error | null;
  refresh: () => Promise<void>;
  resolve: (
    approval: PendingApproval,
    decisions: Decision[],
    options?: { note?: string },
  ) => Promise<void>;
}

/** Scope changes dispose the client and discard outstanding reads and decisions. */
export function usePendingApprovals(
  options: UsePendingApprovalsOptions = {},
): UsePendingApprovalsResult {
  const { client } = useNorilu();
  const { tier } = options;
  const resource = useMemo(() => ({ client, tier }), [client, tier]);
  const [state, setState] = useState<{
    resource: typeof resource;
    approvals: PendingApproval[];
    loading: boolean;
    resolving: string | null;
    error: Error | null;
  }>({ resource, approvals: [], loading: true, resolving: null, error: null });
  const active = useRef(resource);
  active.current = resource;
  const generation = useRef(0);
  const resolving = useRef(false);
  const refresh = useCallback(async () => {
    const request = ++generation.current;
    const update = (values: Partial<typeof state>) => {
      if (active.current === resource && generation.current === request)
        setState((previous) => ({
          ...(previous.resource === resource
            ? previous
            : { approvals: [], loading: true, resolving: null, error: null }),
          resource,
          ...values,
        }));
    };
    update({ loading: true, error: null });
    try {
      const page = await client.approvals.list({ tier });
      update({ approvals: page.data, loading: false });
    } catch (cause) {
      update({
        loading: false,
        approvals: [],
        error: cause instanceof Error ? cause : new Error("Approvals could not be loaded."),
      });
    }
  }, [client, tier, resource]);
  useEffect(() => {
    void refresh();
    return () => {
      generation.current++;
    };
  }, [refresh]);
  const resolve = useCallback(
    async (approval: PendingApproval, decisions: Decision[], options?: { note?: string }) => {
      if (resolving.current) throw new Error("An approval decision is already being submitted.");
      resolving.current = true;
      setState((previous) => ({
        ...previous,
        resource,
        resolving: approval.thread_id,
        error: null,
      }));
      try {
        await client.approvals.resolve(approval.thread_id, approval.turn_id, decisions, options);
        if (active.current === resource) await refresh();
      } catch (cause) {
        if (active.current === resource)
          setState((previous) => ({
            ...previous,
            error:
              cause instanceof Error
                ? cause
                : new NoriluClientError(
                    0,
                    "outcome_unknown",
                    "Refresh approvals before trying again.",
                  ),
          }));
        throw cause;
      } finally {
        resolving.current = false;
        if (active.current === resource) setState((previous) => ({ ...previous, resolving: null }));
      }
    },
    [client, resource, refresh],
  );
  return {
    approvals: state.resource === resource ? state.approvals : [],
    loading: state.resource !== resource || state.loading,
    resolving: state.resource === resource ? state.resolving : null,
    error: state.resource === resource ? state.error : null,
    refresh,
    resolve,
  };
}
