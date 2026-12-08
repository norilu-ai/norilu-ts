import { useEffect, useState } from "react";
import type { Agent as EmbedAgent } from "@norilu/client";
import { AgentBuilder, type AgentBuilderProps } from "./agent-builder";
import { AgentThread } from "./agent-thread";
import { PendingApprovalsView } from "./approval-queue";
import { useNorilu } from "./provider";
import { usePendingApprovals, type UsePendingApprovalsResult } from "./use-pending-approvals";
import { useSpaceAgents } from "./use-space-agents";

export interface AgentWorkspaceProps {
  allowCreate?: boolean;
  approvals?: boolean;
  availableTools?: AgentBuilderProps["availableTools"];
  defaultAgentId?: string;
  allowFeedback?: boolean;
  className?: string;
}

export function AgentWorkspace(props: AgentWorkspaceProps) {
  const { scopeKey } = useNorilu();
  return props.approvals ? (
    <WorkspaceWithApprovals key={scopeKey} {...props} />
  ) : (
    <Workspace key={scopeKey} {...props} />
  );
}

function WorkspaceWithApprovals(props: AgentWorkspaceProps) {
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
  return <Workspace {...props} queue={queue} />;
}

function Workspace({
  allowCreate = false,
  availableTools,
  defaultAgentId,
  allowFeedback,
  className,
  queue,
}: AgentWorkspaceProps & { queue?: UsePendingApprovalsResult }) {
  const { agents, loading, saving, error, refresh, remove } = useSpaceAgents();
  const [selectedId, setSelectedId] = useState(defaultAgentId);
  const [view, setView] = useState<"conversation" | "builder" | "approvals">("conversation");
  const [editing, setEditing] = useState<EmbedAgent>();
  const selected = agents.find(({ id }) => id === selectedId) ?? agents[0];
  const deleteAgent = async (agent: EmbedAgent) => {
    try {
      await remove(agent.id);
      if (editing?.id === agent.id) {
        setEditing(undefined);
        setView("conversation");
      }
    } catch {
      // The list remains intact and the hook exposes the failure for retry.
    }
  };
  return (
    <section
      className={className ? `nrl-workspace ${className}` : "nrl-workspace"}
      aria-label="Agent workspace"
    >
      <aside className="nrl-workspace-sidebar" aria-label="Agents">
        <div className="nrl-queue-header">
          <h2 className="nrl-approval-title">Agents</h2>
          <button
            type="button"
            className="nrl-button"
            disabled={loading || saving}
            onClick={() => void refresh().catch(() => {})}
          >
            Refresh agents
          </button>
        </div>
        {allowCreate && (
          <button
            type="button"
            className="nrl-button nrl-button--primary"
            disabled={saving}
            onClick={() => {
              setEditing(undefined);
              setView("builder");
            }}
          >
            + New agent
          </button>
        )}
        {loading && <p role="status">Loading agents…</p>}
        {error && (
          <p className="nrl-banner nrl-banner--error" role="alert">
            {error.message}
          </p>
        )}
        <ul className="nrl-agent-list">
          {agents.map((agent) => (
            <li className="nrl-agent-row" key={agent.id}>
              <button
                type="button"
                className="nrl-button nrl-agent-select"
                aria-current={
                  view === "conversation" && selected?.id === agent.id ? "true" : undefined
                }
                onClick={() => {
                  setSelectedId(agent.id);
                  setView("conversation");
                }}
              >
                <span>{agent.name}</span>
                <span className="nrl-agent-scope">
                  {agent.scope === "workspace" ? "Workspace" : "Space"}
                </span>
              </button>
              {allowCreate && agent.scope === "space" && (
                <div className="nrl-approval-actions">
                  <button
                    type="button"
                    className="nrl-button nrl-button--ghost"
                    aria-label={`Edit ${agent.name}`}
                    disabled={saving}
                    onClick={() => {
                      setEditing(agent);
                      setView("builder");
                    }}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="nrl-button nrl-button--danger"
                    aria-label={`Delete ${agent.name}`}
                    disabled={saving}
                    onClick={() => void deleteAgent(agent)}
                  >
                    Delete
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
        {queue && (
          <button
            type="button"
            className="nrl-button"
            aria-pressed={view === "approvals"}
            onClick={() => setView("approvals")}
          >
            Pending approvals{" "}
            <span className="nrl-badge" aria-label={`${queue.approvals.length} pending approvals`}>
              ({queue.approvals.length})
            </span>
          </button>
        )}
      </aside>
      <div className="nrl-workspace-content">
        {view === "builder" && allowCreate ? (
          <AgentBuilder
            key={editing?.id ?? "new"}
            agent={editing}
            availableTools={availableTools}
            onCancel={() => setView("conversation")}
            onSaved={(agent) => {
              setSelectedId(agent.id);
              setEditing(undefined);
              setView("conversation");
            }}
          />
        ) : view === "approvals" && queue ? (
          <PendingApprovalsView queue={queue} />
        ) : selected ? (
          <AgentThread key={selected.id} agentId={selected.id} allowFeedback={allowFeedback} />
        ) : (
          !loading && (
            <p className="nrl-empty" role="status">
              {allowCreate
                ? "Create an agent to start a conversation."
                : "No agents are available."}
            </p>
          )
        )}
      </div>
    </section>
  );
}
