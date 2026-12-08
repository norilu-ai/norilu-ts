import { useState, type FormEvent } from "react";
import type { Agent as EmbedAgent, CreateAgentInput } from "@norilu/client";
import { useNorilu } from "./provider";
import { useSpaceAgents } from "./use-space-agents";

export interface AgentBuilderProps {
  agent?: EmbedAgent;
  conversational?: boolean;
  availableTools?: { name: string; label?: string }[];
  onSaved?: (agent: EmbedAgent) => void;
  onCancel?: () => void;
  className?: string;
}

export function AgentBuilder(props: AgentBuilderProps) {
  const { scopeKey } = useNorilu();
  return <BuilderForm key={`${scopeKey}:${props.agent?.id ?? "new"}`} {...props} />;
}

function BuilderForm({
  agent,
  availableTools,
  conversational = true,
  onSaved,
  onCancel,
  className,
}: AgentBuilderProps) {
  const agents = useSpaceAgents();
  const [goal, setGoal] = useState("");
  const [drafting, setDrafting] = useState(false);
  const [name, setName] = useState(agent?.name ?? "");
  const [description, setDescription] = useState(agent?.description ?? "");
  const [instructions, setInstructions] = useState(agent?.instructions ?? "");
  const [tools, setTools] = useState(agent?.tools ?? []);
  const [approvalRequiredTools, setApprovalRequiredTools] = useState(
    agent?.approvalRequiredTools ?? [],
  );
  const [error, setError] = useState<Error | null>(null);
  const draft = async () => {
    if (drafting || agents.saving || goal.trim().length < 4) return;
    setDrafting(true);
    setError(null);
    try {
      const current = {
        ...(name.trim() ? { name: name.trim() } : {}),
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(instructions.trim() ? { instructions: instructions.trim() } : {}),
        ...(tools.length ? { tools } : {}),
        ...(approvalRequiredTools.length ? { approvalRequiredTools } : {}),
      };
      const result = await agents.draft({
        goal: goal.trim(),
        ...(Object.keys(current).length ? { current } : {}),
      });
      setName(result.name);
      setDescription(result.description ?? "");
      setInstructions(result.instructions);
      setTools(result.tools ?? []);
      setApprovalRequiredTools(result.approvalRequiredTools ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause : new Error("Agent could not be drafted."));
    } finally {
      setDrafting(false);
    }
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (agents.saving || drafting) return;
    if (!name.trim() || !instructions.trim()) {
      setError(new Error("Enter a name and instructions."));
      return;
    }
    const input: CreateAgentInput = {
      name: name.trim(),
      ...(description.trim() ? { description: description.trim() } : {}),
      instructions,
      tools,
      approvalRequiredTools,
    };
    let saved: EmbedAgent;
    setError(null);
    try {
      saved = agent ? await agents.update(agent.id, input) : await agents.create(input);
    } catch (cause) {
      setError(cause instanceof Error ? cause : new Error("Agent could not be saved."));
      return;
    }
    onSaved?.(saved);
  };
  if (agent?.scope === "workspace")
    return (
      <p className="nrl-banner" role="status">
        Workspace agents are managed by your operator.
      </p>
    );
  return (
    <form
      className={className ? `nrl-builder ${className}` : "nrl-builder"}
      aria-label={agent ? "Edit agent" : "New agent"}
      aria-busy={agents.saving || drafting}
      onSubmit={(event) => void submit(event)}
    >
      <h2 className="nrl-approval-title">{agent ? "Edit agent" : "New agent"}</h2>
      {error && (
        <p className="nrl-banner nrl-banner--error" role="alert">
          {error.message}
        </p>
      )}
      {conversational && (
        <fieldset className="nrl-builder-prompt" disabled={agents.saving || drafting}>
          <label className="nrl-builder-field">
            Describe what you want this agent to do
            <textarea
              className="nrl-input"
              name="goal"
              rows={3}
              maxLength={4000}
              value={goal}
              onChange={(event) => setGoal(event.target.value)}
            />
          </label>
          <button
            type="button"
            className="nrl-button nrl-button--primary"
            disabled={goal.trim().length < 4 || agents.saving || drafting}
            onClick={() => void draft()}
          >
            {drafting ? "Drafting…" : "Draft agent"}
          </button>
          <p className="nrl-message-text">Review and adjust the draft below before saving.</p>
        </fieldset>
      )}
      <fieldset className="nrl-builder-fields" disabled={agents.saving || drafting}>
        <label className="nrl-builder-field">
          Name
          <input
            className="nrl-input"
            name="name"
            required
            maxLength={64}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label className="nrl-builder-field">
          Description (optional)
          <input
            className="nrl-input"
            name="description"
            maxLength={200}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        <label className="nrl-builder-field">
          Instructions
          <textarea
            className="nrl-input"
            name="instructions"
            required
            rows={8}
            value={instructions}
            onChange={(event) => setInstructions(event.target.value)}
          />
        </label>
        {availableTools && (
          <fieldset className="nrl-builder-tools">
            <legend>Tools</legend>
            {availableTools.length === 0 && (
              <p className="nrl-message-text">No tools are available.</p>
            )}
            {availableTools.map(({ name: tool, label }) => (
              <div className="nrl-builder-tool" key={tool}>
                <label className="nrl-builder-choice">
                  <input
                    type="checkbox"
                    checked={tools.includes(tool)}
                    onChange={(event) => {
                      setTools(
                        event.target.checked
                          ? [...tools, tool]
                          : tools.filter((name) => name !== tool),
                      );
                      if (!event.target.checked)
                        setApprovalRequiredTools(
                          approvalRequiredTools.filter((name) => name !== tool),
                        );
                    }}
                  />
                  {label ?? tool}
                </label>
                {tools.includes(tool) && (
                  <label className="nrl-builder-choice">
                    <input
                      type="checkbox"
                      aria-label={`Require approval for ${label ?? tool}`}
                      checked={approvalRequiredTools.includes(tool)}
                      onChange={(event) =>
                        setApprovalRequiredTools(
                          event.target.checked
                            ? [...approvalRequiredTools, tool]
                            : approvalRequiredTools.filter((name) => name !== tool),
                        )
                      }
                    />
                    Require approval
                  </label>
                )}
              </div>
            ))}
          </fieldset>
        )}
        <div className="nrl-approval-actions">
          <button type="submit" className="nrl-button nrl-button--primary">
            {agents.saving ? "Saving…" : agent ? "Save changes" : "Create agent"}
          </button>
          {onCancel && (
            <button type="button" className="nrl-button" onClick={onCancel}>
              Cancel
            </button>
          )}
        </div>
      </fieldset>
    </form>
  );
}
