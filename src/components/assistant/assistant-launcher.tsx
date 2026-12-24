"use client";

import { MessageCircle } from "lucide-react";
import { openAssistant, useAssistant } from "./assistant-store";

/**
 * The always-there way into the shopping assistant: a round chat button in the bottom corner of
 * every shop page (placed by `ChatDock`). Hidden while the panel is open.
 */
export function AssistantLauncher() {
  const { open } = useAssistant();
  if (open) return null;

  return (
    <button
      type="button"
      onClick={() => openAssistant()}
      aria-haspopup="dialog"
      aria-label="Ask ZIVAN, the shopping assistant"
      className="flex h-14 items-center gap-2 rounded-full bg-ink pl-4 pr-4 text-paper shadow-lg shadow-ink/20 transition-colors duration-300 animate-fade-in hover:bg-ink-soft sm:pr-5"
    >
      <span className="relative flex h-6 w-6 items-center justify-center">
        <MessageCircle className="h-6 w-6" strokeWidth={1.5} aria-hidden />
        <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-gold ring-2 ring-ink" aria-hidden />
      </span>
      <span className="label hidden sm:inline">Ask ZIVAN</span>
    </button>
  );
}
