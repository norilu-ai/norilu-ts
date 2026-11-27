import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { NoriluClient, ThreadSummary } from "@norilu/client";
import { useNorilu } from "./provider";

export interface UseThreadsResult {
  threads: ThreadSummary[];
  nextCursor: string | null;
  loading: boolean;
  error: Error | null;
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
  create: NoriluClient["threads"]["create"];
  get: NoriluClient["threads"]["get"];
  delete: NoriluClient["threads"]["delete"];
}

/** The client's thread store remains the single source of truth for list mutations. */
export function useThreads(): UseThreadsResult {
  const { client } = useNorilu();
  const store = client.threads;
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const [status, setStatus] = useState<{
    client: NoriluClient;
    pending: number;
    error: Error | null;
  }>({
    client,
    pending: 1,
    error: null,
  });
  const active = useRef<NoriluClient | null>(client);
  const run = useCallback(
    async <T>(operation: () => Promise<T>): Promise<T> => {
      if (active.current !== client) throw new Error("This thread list is no longer active.");
      setStatus((previous) => ({
        client,
        pending: previous.client === client ? previous.pending + 1 : 1,
        error: null,
      }));
      try {
        const result = await operation();
        if (active.current !== client) throw new Error("This thread list is no longer active.");
        return result;
      } catch (cause) {
        if (active.current === client)
          setStatus((previous) => ({
            ...previous,
            error: cause instanceof Error ? cause : new Error("Threads could not be loaded."),
          }));
        throw cause;
      } finally {
        if (active.current === client)
          setStatus((previous) => ({ ...previous, pending: Math.max(0, previous.pending - 1) }));
      }
    },
    [client],
  );
  const refresh = useCallback(async () => {
    await run(() => store.list());
  }, [store, run]);
  useEffect(() => {
    active.current = client;
    setStatus({ client, pending: 0, error: null });
    void refresh().catch(() => {});
    return () => {
      active.current = null;
    };
  }, [client, refresh]);
  return useMemo(
    () => ({
      threads: snapshot.threads,
      nextCursor: snapshot.nextCursor,
      loading: status.client !== client || status.pending > 0,
      error: status.client === client ? status.error : null,
      refresh,
      loadMore: async () => {
        const after = snapshot.nextCursor;
        if (after) await run(() => store.list({ after }));
      },
      create: (options) => run(() => store.create(options)),
      get: (id) => run(() => store.get(id)),
      delete: (id) => run(() => store.delete(id)),
    }),
    [snapshot, status, client, refresh, run, store],
  );
}
