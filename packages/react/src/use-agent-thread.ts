import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { Decision, SendOptions, ThreadClient, ThreadState } from "@norilu/client";
import { useNorilu } from "./provider";

export interface UseAgentThreadOptions {
  /** Agent ID (`def_...`) bound to this thread. */
  agentId: string;
  /** Optional existing thread ID (`thr_...`) to load and continue. */
  threadId?: string | null;
  /** Automatically call `refresh()` when opening an existing `threadId`. Defaults to `true`. */
  autoRefresh?: boolean;
}

export interface UseAgentThreadResult {
  state: ThreadState;
  threadId: string | null;
  send: (input: string, options?: SendOptions) => Promise<void>;
  approve: (decisions: Decision[], options?: { idempotencyKey?: string }) => Promise<void>;
  approveAll: () => Promise<void>;
  denyAll: () => Promise<void>;
  cancel: () => Promise<void>;
  refresh: () => Promise<void>;
  reportIssue: (
    turnId: string,
    issue: { reason: string; expectedBehavior?: string },
  ) => Promise<void>;
  uploadFile: ThreadClient["uploadFile"];
  downloadArtifact: ThreadClient["downloadArtifact"];
}

export function useAgentThread(options: UseAgentThreadOptions): UseAgentThreadResult {
  const { client, scopeKey } = useNorilu();
  const { agentId } = options;
  const initialThreadId = options.threadId ?? undefined;
  const autoRefresh = options.autoRefresh ?? true;

  const thread = useMemo(
    () => client.thread({ agentId, threadId: initialThreadId }),
    [client, scopeKey, agentId, initialThreadId],
  );

  useEffect(() => {
    if (initialThreadId && autoRefresh) void thread.refresh();
    return () => thread.dispose();
  }, [thread, initialThreadId, autoRefresh]);

  const state = useSyncExternalStore(thread.subscribe, thread.getSnapshot, thread.getSnapshot);

  return useMemo(
    () => ({
      state,
      threadId: state.threadId,
      send: (input, sendOptions) => thread.send(input, sendOptions),
      approve: (decisions, approveOptions) => thread.approve(decisions, approveOptions),
      approveAll: () => thread.approveAll(),
      denyAll: () => thread.denyAll(),
      cancel: () => thread.cancel(),
      refresh: () => thread.refresh(),
      reportIssue: (turnId, issue) => thread.reportIssue(turnId, issue),
      uploadFile: (file, name) => thread.uploadFile(file, name),
      downloadArtifact: (artifactId) => thread.downloadArtifact(artifactId),
    }),
    [state, thread],
  );
}
