import { useState } from "react";
import type { PendingApproval } from "@norilu/client";
import { ApprovalCard } from "./agent-thread";
import {
  usePendingApprovals,
  type UsePendingApprovalsOptions,
  type UsePendingApprovalsResult,
} from "./use-pending-approvals";

export interface ApprovalQueueProps extends UsePendingApprovalsOptions {
  className?: string;
}

function QueueItem({
  approval,
  busy,
  resolve,
}: {
  approval: PendingApproval;
  busy: boolean;
  resolve: ReturnType<typeof usePendingApprovals>["resolve"];
}) {
  const [note, setNote] = useState("");
  const decide = async (approve: boolean) => {
    try {
      await resolve(
        approval,
        approval.approvals.map(({ call_id }) => ({ call_id, approve })),
        note.trim() ? { note: note.trim() } : undefined,
      );
    } catch {
      // The hook exposes the error, and the queue keeps this action visible for refresh.
    }
  };
  return (
    <li className="nrl-queue-item">
      <p className="nrl-message-text">Requested by {approval.user ?? "server"}</p>
      <ApprovalCard
        turnId={approval.turn_id}
        calls={approval.approvals}
        canApprove={approval.approvals.every((call) => call.can_approve)}
        busy={busy}
        onApproveAll={() => decide(true)}
        onDenyAll={() => decide(false)}
      />
      <label className="nrl-queue-note">
        Decision note (optional)
        <textarea
          className="nrl-input"
          rows={2}
          maxLength={4000}
          value={note}
          disabled={busy}
          onChange={(event) => setNote(event.target.value)}
        />
      </label>
    </li>
  );
}

/** An unbranded reviewer inbox scoped by the provider's server-minted token. */
export function ApprovalQueue({ tier, className }: ApprovalQueueProps) {
  const queue = usePendingApprovals({ tier });
  return <PendingApprovalsView queue={queue} className={className} />;
}

/** Shared view lets the drawer's badge and decisions use the same resource. */
export function PendingApprovalsView({
  queue,
  className,
}: {
  queue: UsePendingApprovalsResult;
  className?: string;
}) {
  return (
    <section
      className={className ? `nrl-queue ${className}` : "nrl-queue"}
      aria-label="Pending approvals"
      aria-busy={queue.loading || queue.resolving !== null}
    >
      <div className="nrl-queue-header">
        <h2 className="nrl-approval-title">Pending approvals</h2>
        <button
          type="button"
          className="nrl-button"
          disabled={queue.loading || queue.resolving !== null}
          onClick={() => void queue.refresh()}
        >
          Refresh
        </button>
      </div>
      {queue.error && (
        <p className="nrl-banner nrl-banner--error" role="alert">
          {queue.error.message}
        </p>
      )}
      {queue.loading && <p role="status">Loading approvals…</p>}
      {!queue.loading && !queue.error && queue.approvals.length === 0 && (
        <p className="nrl-empty" role="status">
          No actions are waiting for your approval.
        </p>
      )}
      <ul className="nrl-queue-list">
        {queue.approvals.map((approval) => (
          <QueueItem
            key={approval.thread_id + ":" + approval.turn_id}
            approval={approval}
            busy={queue.resolving !== null || queue.loading}
            resolve={queue.resolve}
          />
        ))}
      </ul>
    </section>
  );
}
