import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { Agent, NoriluClient } from "@norilu/client";
import { useNorilu } from "./provider";

export interface UseSpaceAgentsResult {
  agents: Agent[];
  loading: boolean;
  saving: boolean;
  error: Error | null;
  refresh: () => Promise<void>;
  draft: NoriluClient["agents"]["draft"];
  create: NoriluClient["agents"]["create"];
  update: NoriluClient["agents"]["update"];
  remove: NoriluClient["agents"]["delete"];
}

type AgentState = Pick<UseSpaceAgentsResult, "agents" | "loading" | "saving" | "error">;

/** One list per provider client, shared by builders and workspaces in that scope. */
function createAgentStore(client: NoriluClient) {
  let state: AgentState = { agents: [], loading: true, saving: false, error: null };
  let started = false;
  let generation = 0;
  let pending = 0;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<AgentState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  const refresh = async () => {
    started = true;
    const request = ++generation;
    set({ loading: true, error: null });
    try {
      const page = await client.agents.list();
      if (request === generation) set({ agents: page.data, loading: false });
    } catch (cause) {
      if (request === generation) set({ loading: false, error: asError(cause) });
      throw cause;
    }
  };
  const mutate = async <T>(operation: () => Promise<T>, apply: (result: T) => Agent[]) => {
    pending++;
    set({ saving: true, error: null });
    try {
      const result = await operation();
      // An older list response must never undo a successful mutation.
      const needsInitialList = state.loading && state.agents.length === 0;
      generation++;
      set({ agents: apply(result), loading: false });
      // A save can finish before the first list, which still needs its other agents.
      if (needsInitialList) void refresh().catch(() => {});
      return result;
    } catch (cause) {
      set({ error: asError(cause) });
      throw cause;
    } finally {
      pending--;
      set({ saving: pending > 0 });
    }
  };
  return {
    getSnapshot: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    load: () => {
      if (!started) void refresh().catch(() => {});
    },
    refresh,
    create: (input: Parameters<NoriluClient["agents"]["create"]>[0]) =>
      mutate(
        () => client.agents.create(input),
        (agent) => [...state.agents, agent],
      ),
    update: (id: string, input: Parameters<NoriluClient["agents"]["update"]>[1]) =>
      mutate(
        () => client.agents.update(id, input),
        (agent) => state.agents.map((item) => (item.id === id ? agent : item)),
      ),
    remove: (id: string) =>
      mutate(
        () => client.agents.delete(id),
        () => state.agents.filter((item) => item.id !== id),
      ),
  };
}

function asError(cause: unknown): Error {
  return cause instanceof Error ? cause : new Error("Agents could not be loaded or saved.");
}

const stores = new WeakMap<NoriluClient, ReturnType<typeof createAgentStore>>();

export function useSpaceAgents(): UseSpaceAgentsResult {
  const { client } = useNorilu();
  let store = stores.get(client);
  if (!store) {
    store = createAgentStore(client);
    stores.set(client, store);
  }
  const resource = store;
  const state = useSyncExternalStore(
    resource.subscribe,
    resource.getSnapshot,
    resource.getSnapshot,
  );
  const active = useRef<NoriluClient | null>(client);
  active.current = client;
  useEffect(() => {
    active.current = client;
    resource.load();
    return () => {
      active.current = null;
    };
  }, [client, resource]);
  const actions = useMemo(() => {
    const run = async <T>(operation: () => Promise<T>): Promise<T> => {
      if (active.current !== client) throw new Error("This agent list is no longer active.");
      const result = await operation();
      if (active.current !== client) throw new Error("This agent list is no longer active.");
      return result;
    };
    return {
      refresh: () => run(resource.refresh),
      draft: (input: Parameters<NoriluClient["agents"]["draft"]>[0]) =>
        run(() => client.agents.draft(input)),
      create: (input: Parameters<typeof resource.create>[0]) => run(() => resource.create(input)),
      update: (id: string, input: Parameters<typeof resource.update>[1]) =>
        run(() => resource.update(id, input)),
      remove: (id: string) => run(() => resource.remove(id)),
    };
  }, [client, resource]);
  return { ...state, ...actions };
}
