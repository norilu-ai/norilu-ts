import { createConversation, type ConversationState } from "@norilu/client";

const id = document.body.dataset.conversation;
const form = document.querySelector("form");
const message = document.querySelector<HTMLInputElement>("#message");
const send = document.querySelector<HTMLButtonElement>('button[type="submit"]');
const refresh = document.querySelector<HTMLButtonElement>("#refresh");
const status = document.querySelector("#status");
const reply = document.querySelector("#reply");
const project = document.querySelector("#project");
if (!id || !form || !message || !send || !refresh || !status || !reply || !project) {
  throw new Error("Missing demo controls");
}
project.textContent = id + " project";

const render = ({ phase, conversation, pendingText, canSend, canRefresh }: ConversationState) => {
  const latest = conversation?.turns.at(-1);
  const saved = conversation?.status;
  send.disabled = !canSend;
  refresh.disabled = !canRefresh;
  if (phase === "unconfirmed") status.textContent = "Reply unconfirmed. Check the saved reply.";
  else if (phase === "error") status.textContent = "The request failed.";
  else if (!canRefresh)
    status.textContent =
      phase === "loading" ? "Loading…" : phase === "sending" ? "Sending…" : "Working…";
  else if (saved === "requires_action") status.textContent = "Waiting for approval in Norilu.";
  else if (saved === "waiting") status.textContent = "Waiting to resume.";
  else if (saved === "in_progress") status.textContent = "The agent is still working.";
  else status.textContent = latest?.status ?? "Ready";
  reply.textContent = pendingText || latest?.output || "";
};

// docs:start conversation-store
const chat = createConversation(id);
chat.subscribe(render);
void chat.refresh().catch(() => {}); // render handles the error state
// docs:end

form.addEventListener("submit", (event) => {
  event.preventDefault();
  void chat.send(message.value).catch(() => {});
});
refresh.addEventListener("click", () => void chat.refresh().catch(() => {}));
window.addEventListener("pagehide", () => chat.dispose());
