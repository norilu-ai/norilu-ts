import { ChatHTTPError, createConversation } from "@norilu/client";
import { useChat, useChatInput } from "@norilu/react";
import { createRoot } from "react-dom/client";

const id = document.body.dataset.conversation;
const root = document.querySelector("#chat");
if (!id || !root) throw new Error("Missing demo conversation");

const toolTitles = new Map([
  ["listTasks", "Project tasks"],
  ["listMilestones", "Project milestones"],
]);

const toolStatuses = {
  running: "Running",
  completed: "Completed",
  failed: "Failed",
  interrupted: "Interrupted",
};

// docs:start conversation-store
const chat = createConversation(id, { followActive: true });
const refresh = () => void chat.refresh().catch(() => {});
refresh();
// docs:end

function ProjectChat() {
  const state = useChat(chat);
  const { input, handleInputChange, handleSubmit } = useChatInput(state);
  const savedStatus = state.conversation?.status;
  const error = state.error;
  let errorMessage = error?.message;
  if (error instanceof ChatHTTPError && error.status === 429) {
    errorMessage = error.code === "daily_turn_limit"
      ? "This demo reached its daily message limit."
      : "This demo reached a request or conversation limit.";
  }
  let status = "Ready";
  if (state.phase === "unconfirmed") status = "Reply unconfirmed. Check the saved reply.";
  else if (state.phase === "error") status = "The request failed.";
  else if (state.phase === "sending") status = "Sending…";
  else if (state.phase === "working" || savedStatus === "in_progress") status = "Working…";
  else if (state.phase === "loading") status = "Loading…";
  else if (savedStatus === "requires_action") status = "Waiting for approval in Norilu.";
  else if (savedStatus === "waiting") status = "Waiting to resume.";
  else if (savedStatus === "failed") status = "The reply failed.";
  else if (savedStatus === "cancelled") status = "The reply was cancelled.";

  return (
    <>
      <p>{id} project</p>
      <div aria-label="Conversation">
        {state.messages.map((message) => (
          <article key={message.id} aria-label={message.role === "user" ? "You" : "Agent"}>
            {message.steps && message.steps.length > 0 && (
              <ol aria-label="Work steps">
                {message.steps.map((step) => (
                  <li key={step.id} data-step={step.id}>
                    {step.text && <p data-step-text>{step.text}</p>}
                    {step.toolCalls.length > 0 && (
                      <ul aria-label="Tool calls">
                        {step.toolCalls.map((call) => (
                          <li key={call.toolCallId} data-tool-call={call.toolCallId} data-status={call.status}>
                            <strong>{toolTitles.get(call.toolName) ?? call.toolName}</strong>
                            {" · "}
                            {toolStatuses[call.status]}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ol>
            )}
            {message.text && <p>{message.text}</p>}
          </article>
        ))}
      </div>
      <p role="status">{status}</p>
      {errorMessage && state.phase !== "unconfirmed" && <p role="alert">{errorMessage}</p>}
      <form onSubmit={handleSubmit}>
        <label htmlFor="message">Ask about your project</label>{" "}
        <input
          id="message"
          name="message"
          required
          maxLength={8000}
          value={input}
          placeholder="What needs my attention?"
          onChange={handleInputChange}
        />{" "}
        <button type="submit" disabled={!state.canSend || !input.trim()}>Send</button>{" "}
        <button type="button" onClick={refresh} disabled={!state.canRefresh}>Check saved reply</button>
      </form>
    </>
  );
}

createRoot(root).render(<ProjectChat />);
window.addEventListener("pagehide", (event) => {
  if (!event.persisted) chat.dispose();
});
