"use client";

import { OutcomeUnknownError, type ConversationStore } from "@norilu/core";
import { useState, useSyncExternalStore, type ChangeEvent, type FormEvent } from "react";

export function useChat(chat: ConversationStore) {
  const state = useSyncExternalStore(chat.subscribe, chat.getSnapshot, chat.getSnapshot);
  return { ...state, sendMessage: chat.send, refresh: chat.refresh };
}

type ChatActions = Pick<ReturnType<typeof useChat>, "canSend" | "sendMessage">;

export function useChatInput({ canSend, sendMessage }: ChatActions) {
  const [draft, setDraft] = useState<{ sendMessage: ChatActions["sendMessage"]; text: string }>();
  const input = draft?.sendMessage === sendMessage ? draft.text : "";

  function setInput(text: string) {
    setDraft({ sendMessage, text });
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
    setInput(event.currentTarget.value);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSend || !input.trim()) return;
    try {
      await sendMessage(input);
    } catch (error) {
      // A confirmed rejection keeps the draft. An unconfirmed message may have
      // been accepted, so the UI prompts the user to refresh the saved state.
      if (!(error instanceof OutcomeUnknownError)) return;
    }
    setDraft((current) => current === draft ? undefined : current);
  }

  return { input, setInput, handleInputChange, handleSubmit };
}
