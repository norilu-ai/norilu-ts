import type { ThreadSnapshot } from "@norilu/client";
import { useThreads } from "./use-threads";

export interface ThreadListProps {
  agentId: string;
  selectedThreadId?: string | null;
  onSelect: (thread: ThreadSnapshot | null) => void;
  className?: string;
}

export function ThreadList({ agentId, selectedThreadId, onSelect, className }: ThreadListProps) {
  const list = useThreads();
  const select = async (id?: string) => {
    try {
      const thread = id ? await list.get(id) : await list.create({ agentId });
      onSelect(thread);
    } catch {
      /* The hook displays the failure and keeps the current selection. */
    }
  };
  const remove = async (id: string) => {
    try {
      await list.delete(id);
      if (id === selectedThreadId) onSelect(null);
    } catch {
      /* Keep the failed deletion available for retry. */
    }
  };
  return (
    <nav
      className={`nrl-thread-list${className ? ` ${className}` : ""}`}
      aria-label="Conversations"
      aria-busy={list.loading}
    >
      <div className="nrl-queue-header">
        <button
          type="button"
          className="nrl-button nrl-button--primary"
          disabled={list.loading}
          onClick={() => void select()}
        >
          New conversation
        </button>
        <button
          type="button"
          className="nrl-button"
          disabled={list.loading}
          onClick={() => void list.refresh().catch(() => {})}
        >
          Refresh
        </button>
      </div>
      {list.error && <p role="alert">{list.error.message}</p>}
      {list.loading && <p role="status">Loading conversations…</p>}
      {!list.loading && !list.error && list.threads.length === 0 && (
        <p className="nrl-empty">No conversations yet.</p>
      )}
      <ul className="nrl-queue-list">
        {list.threads.map((thread) => (
          <li key={thread.id} className="nrl-thread-row">
            <button
              type="button"
              className="nrl-button nrl-thread-select"
              aria-current={selectedThreadId === thread.id ? "true" : undefined}
              disabled={list.loading}
              onClick={() => void select(thread.id)}
            >{`Conversation ${thread.id.slice(4, 12)}`}</button>
            <button
              type="button"
              className="nrl-button nrl-button--ghost"
              aria-label={`Delete conversation ${thread.id}`}
              disabled={list.loading}
              onClick={() => void remove(thread.id)}
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
      {list.nextCursor && (
        <button
          type="button"
          className="nrl-button"
          disabled={list.loading}
          onClick={() => void list.loadMore().catch(() => {})}
        >
          Load more
        </button>
      )}
    </nav>
  );
}
