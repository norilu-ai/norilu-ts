import { useEffect, useId, useRef, useState } from "react";
import { AgentThread, type AgentThreadProps } from "./agent-thread";
import { PendingApprovalsView } from "./approval-queue";
import { usePendingApprovals, type UsePendingApprovalsResult } from "./use-pending-approvals";

export interface AgentDrawerProps extends AgentThreadProps {
  title?: string;
  launcherLabel?: string;
  /** Requires an approval-capable browser token. Refreshes every 15 seconds and on focus. */
  approvals?: boolean;
}

export function AgentDrawer(props: AgentDrawerProps) {
  return props.approvals ? <DrawerWithApprovals {...props} /> : <Drawer {...props} />;
}

function DrawerWithApprovals(props: AgentDrawerProps) {
  const queue = usePendingApprovals();
  useEffect(() => {
    const refresh = () => void queue.refresh();
    const timer = window.setInterval(refresh, 15_000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [queue.refresh]);
  return <Drawer {...props} queue={queue} />;
}

function Drawer({
  title = "Assistant",
  launcherLabel = "Open assistant",
  approvals: _approvals,
  queue,
  ...threadProps
}: AgentDrawerProps & { queue?: UsePendingApprovalsResult }) {
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const [tab, setTab] = useState<"conversation" | "approvals">("conversation");
  const launcher = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (open) closeButton.current?.focus();
  }, [open]);
  const close = () => {
    setOpen(false);
    launcher.current?.focus();
  };
  const count = queue?.approvals.length ?? 0;
  return (
    <div className="nrl-drawer-root">
      <button
        ref={launcher}
        type="button"
        className="nrl-button nrl-button--primary nrl-launcher"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          if (open) close();
          else {
            setOpened(true);
            setOpen(true);
          }
        }}
      >
        {launcherLabel}
        {queue && (
          <span className="nrl-badge" role="status" aria-label={`${count} pending approvals`}>
            {count}
          </span>
        )}
      </button>
      <section
        id={id}
        className="nrl-drawer"
        role="dialog"
        aria-label={title}
        hidden={!open}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            close();
          }
        }}
      >
        <header className="nrl-queue-header">
          <h2 className="nrl-approval-title">{title}</h2>
          <button
            ref={closeButton}
            type="button"
            className="nrl-button nrl-button--ghost"
            onClick={close}
          >
            Close
          </button>
        </header>
        {queue && (
          <div role="tablist" aria-label="Assistant views" className="nrl-drawer-tabs">
            {(["conversation", "approvals"] as const).map((name) => (
              <button
                key={name}
                id={`${id}-${name}-tab`}
                type="button"
                className="nrl-button"
                role="tab"
                aria-selected={tab === name}
                aria-controls={`${id}-${name}`}
                tabIndex={tab === name ? 0 : -1}
                onClick={() => setTab(name)}
                onKeyDown={(event) => {
                  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                  event.preventDefault();
                  const next =
                    event.key === "Home"
                      ? "conversation"
                      : event.key === "End"
                        ? "approvals"
                        : name === "conversation"
                          ? "approvals"
                          : "conversation";
                  setTab(next);
                  event.currentTarget.parentElement
                    ?.querySelector<HTMLButtonElement>(`[id="${id}-${next}-tab"]`)
                    ?.focus();
                }}
              >
                {name === "conversation" ? "Conversation" : `Approvals (${count})`}
              </button>
            ))}
          </div>
        )}
        <div
          id={`${id}-conversation`}
          role={queue ? "tabpanel" : undefined}
          aria-labelledby={queue ? `${id}-conversation-tab` : undefined}
          hidden={tab !== "conversation"}
          className="nrl-drawer-content"
        >
          {opened && <AgentThread {...threadProps} />}
        </div>
        {queue && (
          <div
            id={`${id}-approvals`}
            role="tabpanel"
            aria-labelledby={`${id}-approvals-tab`}
            hidden={tab !== "approvals"}
            className="nrl-drawer-content"
          >
            <PendingApprovalsView queue={queue} />
          </div>
        )}
      </section>
    </div>
  );
}
