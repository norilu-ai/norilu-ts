import { useState, type ComponentType, type FormEvent } from "react";
import type {
  Artifact,
  PendingToolCall,
  ThreadMessage,
  ThreadState,
  ToolCallStep,
} from "@norilu/client";
import { InterruptButton } from "./interrupt-button";
import { useAgentThread, type UseAgentThreadOptions } from "./use-agent-thread";

export interface MessageSlotProps {
  message: ThreadMessage;
}

export interface ToolCallSlotProps {
  step: ToolCallStep;
}

export interface ApprovalCardSlotProps {
  turnId: string;
  calls: PendingToolCall[];
  canApprove: boolean;
  busy: boolean;
  onApproveAll: () => Promise<void>;
  onDenyAll: () => Promise<void>;
}

export interface ArtifactCardSlotProps {
  artifact: Artifact;
  onDownload: (artifactId: string) => Promise<void>;
}

export interface ComposerSlotProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => Promise<void>;
  onCancel: () => Promise<void>;
  busy: boolean;
  placeholder: string;
}

export interface AgentThreadComponents {
  Message?: ComponentType<MessageSlotProps>;
  ToolCall?: ComponentType<ToolCallSlotProps>;
  ApprovalCard?: ComponentType<ApprovalCardSlotProps>;
  ArtifactCard?: ComponentType<ArtifactCardSlotProps>;
  Composer?: ComponentType<ComposerSlotProps>;
  EmptyState?: ComponentType;
}

export interface AgentThreadProps extends UseAgentThreadOptions {
  placeholder?: string;
  emptyText?: string;
  allowFeedback?: boolean;
  className?: string;
  components?: AgentThreadComponents;
  /** Optional controlled state override for testing or custom wrappers. */
  stateOverride?: ThreadState;
}

function formatArguments(raw: string | null): string {
  if (!raw) return "{}";
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export function ToolStep({ step }: ToolCallSlotProps) {
  const statusLabel =
    step.status === "running"
      ? "Running"
      : step.status === "completed"
        ? "Done"
        : step.status === "failed"
          ? "Failed"
          : step.status === "requires_action"
            ? "Needs approval"
            : "Stopped";
  return (
    <div className="nrl-tool">
      <span className="nrl-tool-name">{step.label}</span>
      <span className={`nrl-tool-status nrl-tool-status--${step.status}`}>{statusLabel}</span>
      {step.durationMs !== undefined && <span>{step.durationMs}ms</span>}
    </div>
  );
}

export function ApprovalCard({
  calls,
  canApprove,
  busy,
  onApproveAll,
  onDenyAll,
}: ApprovalCardSlotProps) {
  return (
    <section className="nrl-approval" aria-label="Action approval required">
      <h3 className="nrl-approval-title">
        {calls.length === 1 ? "Approval required" : `${calls.length} actions require approval`}
      </h3>
      {calls.map((call) => (
        <div key={call.call_id} className="nrl-approval-call">
          <div className="nrl-tool-name">{call.name}</div>
          {call.tier && <span className="nrl-tool-status">{call.tier} tier</span>}
          {call.arguments !== null && (
            <pre className="nrl-approval-args">{formatArguments(call.arguments)}</pre>
          )}
        </div>
      ))}
      {canApprove && calls.every((call) => call.can_approve !== false) ? (
        <div className="nrl-approval-actions">
          <button
            type="button"
            className="nrl-button nrl-button--primary"
            disabled={busy}
            onClick={() => void onApproveAll()}
          >
            Approve
          </button>
          <button
            type="button"
            className="nrl-button nrl-button--danger"
            disabled={busy}
            onClick={() => void onDenyAll()}
          >
            Deny
          </button>
        </div>
      ) : (
        <p className="nrl-message-text">Requires approval from an authorized reviewer</p>
      )}
    </section>
  );
}

export function ArtifactCard({ artifact, onDownload }: ArtifactCardSlotProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const download = async () => {
    setBusy(true);
    setError(null);
    try {
      await onDownload(artifact.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Download failed. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="nrl-artifact">
      <span>{artifact.title}</span>
      <button
        type="button"
        className="nrl-button nrl-button--ghost"
        disabled={busy}
        onClick={() => void download()}
      >
        {busy ? "Downloading…" : "Download"}
      </button>
      {error && <span role="alert">{error}</span>}
    </div>
  );
}

export function AgentThread({
  agentId,
  threadId,
  autoRefresh,
  placeholder = "Send a message...",
  emptyText = "Start a conversation.",
  allowFeedback = false,
  className,
  components,
  stateOverride,
}: AgentThreadProps) {
  const thread = useAgentThread({ agentId, threadId, autoRefresh });
  const state = stateOverride ?? thread.state;
  const [draft, setDraft] = useState("");
  const [feedbackTurn, setFeedbackTurn] = useState<string | null>(null);
  const [feedbackReason, setFeedbackReason] = useState("");
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  const busy = state.status === "streaming" || state.status === "loading";
  const MessageSlot = components?.Message;
  const ToolCallSlot = components?.ToolCall ?? ToolStep;
  const ApprovalSlot = components?.ApprovalCard ?? ApprovalCard;
  const ArtifactSlot = components?.ArtifactCard ?? ArtifactCard;
  const ComposerSlot = components?.Composer;
  const EmptySlot = components?.EmptyState;

  const submitMessage = async () => {
    const trimmed = draft.trim();
    if (!trimmed || busy) return;
    setDraft("");
    await thread.send(trimmed);
  };

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submitMessage();
  };

  const handleDownload = async (artifactId: string) => {
    const blob = await thread.downloadArtifact(artifactId);
    if (typeof URL === "undefined" || typeof document === "undefined") return;
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = artifactId;
    link.click();
    URL.revokeObjectURL(href);
  };

  const submitFeedback = async (turnId: string) => {
    const reason = feedbackReason.trim();
    if (!reason || submittingFeedback) return;
    setSubmittingFeedback(true);
    try {
      await thread.reportIssue(turnId, { reason });
      setFeedbackTurn(null);
      setFeedbackReason("");
    } finally {
      setSubmittingFeedback(false);
    }
  };

  return (
    <div className={className ? `nrl-thread ${className}` : "nrl-thread"}>
      <div className="nrl-messages" role="log" aria-live="polite">
        {state.messages.length === 0 && !state.activeStream && (
          <div className="nrl-empty">{EmptySlot ? <EmptySlot /> : emptyText}</div>
        )}

        {state.messages.map((message) => {
          if (MessageSlot) return <MessageSlot key={message.id} message={message} />;
          return (
            <article key={message.id} className={`nrl-message nrl-message--${message.role}`}>
              {message.toolCalls && message.toolCalls.length > 0 && (
                <div className="nrl-tools">
                  {message.toolCalls.map((step) => (
                    <ToolCallSlot key={step.callId} step={step} />
                  ))}
                </div>
              )}
              {message.text && <p className="nrl-message-text">{message.text}</p>}
              {message.artifacts && message.artifacts.length > 0 && (
                <div className="nrl-artifacts">
                  {message.artifacts.map((artifact) => (
                    <ArtifactSlot
                      key={artifact.id}
                      artifact={artifact}
                      onDownload={handleDownload}
                    />
                  ))}
                </div>
              )}
              {allowFeedback && message.role === "assistant" && message.turnId && (
                <div>
                  <button
                    type="button"
                    className="nrl-button nrl-button--ghost"
                    onClick={() =>
                      setFeedbackTurn(feedbackTurn === message.turnId ? null : message.turnId)
                    }
                  >
                    Report issue
                  </button>
                  {feedbackTurn === message.turnId && (
                    <div className="nrl-feedback">
                      <textarea
                        className="nrl-input"
                        rows={2}
                        placeholder="What went wrong?"
                        value={feedbackReason}
                        onChange={(event) => setFeedbackReason(event.target.value)}
                      />
                      <div className="nrl-approval-actions">
                        <button
                          type="button"
                          className="nrl-button nrl-button--primary"
                          disabled={submittingFeedback || !feedbackReason.trim()}
                          onClick={() => void submitFeedback(message.turnId!)}
                        >
                          Submit
                        </button>
                        <button
                          type="button"
                          className="nrl-button"
                          onClick={() => setFeedbackTurn(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </article>
          );
        })}

        {state.activeStream && (
          <article className="nrl-message nrl-message--assistant" aria-busy="true">
            {state.activeStream.toolCalls.length > 0 && (
              <div className="nrl-tools">
                {state.activeStream.toolCalls.map((step) => (
                  <ToolCallSlot key={step.callId} step={step} />
                ))}
              </div>
            )}
            {state.activeStream.text && (
              <p className="nrl-message-text">{state.activeStream.text}</p>
            )}
          </article>
        )}
      </div>

      {state.pendingApproval && (
        <ApprovalSlot
          turnId={state.pendingApproval.turnId}
          calls={state.pendingApproval.calls}
          canApprove={state.pendingApproval.canApprove}
          busy={busy}
          onApproveAll={() => thread.approveAll()}
          onDenyAll={() => thread.denyAll()}
        />
      )}

      {state.connectorRequired && (
        <div className="nrl-banner" role="status">
          <span>
            Connection required ({state.connectorRequired.provider}):{" "}
            {state.connectorRequired.reason}
          </span>
        </div>
      )}

      {state.error && (
        <div className="nrl-banner nrl-banner--error" role="alert">
          <span>{state.error.message}</span>
          <button type="button" className="nrl-button" onClick={() => void thread.refresh()}>
            Refresh
          </button>
        </div>
      )}

      {ComposerSlot ? (
        <ComposerSlot
          value={draft}
          onChange={setDraft}
          onSubmit={submitMessage}
          onCancel={() => thread.cancel()}
          busy={busy}
          placeholder={placeholder}
        />
      ) : (
        <form className="nrl-composer" onSubmit={handleFormSubmit}>
          <textarea
            className="nrl-input"
            rows={1}
            aria-label="Message"
            placeholder={placeholder}
            value={draft}
            disabled={busy}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void submitMessage();
              }
            }}
          />
          {busy ? (
            <InterruptButton cancel={thread.cancel} />
          ) : (
            <button
              type="submit"
              className="nrl-button nrl-button--primary"
              disabled={!draft.trim()}
            >
              Send
            </button>
          )}
        </form>
      )}
    </div>
  );
}
