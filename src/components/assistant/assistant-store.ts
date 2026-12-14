"use client";

import { useSyncExternalStore } from "react";
import type { AssistantAction, AssistantCard, AssistantEvent, AssistantTurn } from "@/lib/assistant/types";

/**
 * The assistant panel's state: open or closed, and this visit's conversation. The conversation is
 * kept in the browser's sessionStorage only (gone when the tab closes) and is never stored by the
 * shop; recent turns are sent with each question so the assistant can follow along.
 */

export type Entry =
  | { id: number; role: "user"; text: string }
  | { id: number; role: "assistant"; text: string; cards: AssistantCard[]; actions: AssistantAction[]; failed?: boolean };

type State = { open: boolean; entries: Entry[]; status: string | null; busy: boolean };

const KEY = "zivan-assistant";
const MAX_ENTRIES = 40;
let state: State = { open: false, entries: [], status: null, busy: false };
let loaded = false;
const listeners = new Set<() => void>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  if (next.entries) {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(state.entries.slice(-MAX_ENTRIES)));
    } catch {
      // Storage blocked or full: the conversation still works for this page view.
    }
  }
  listeners.forEach((l) => l());
}

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "[]");
    if (Array.isArray(saved)) state = { ...state, entries: saved.filter((e) => e && (e.role === "user" || e.role === "assistant") && typeof e.text === "string") };
  } catch {
    // Unreadable: start afresh.
  }
}

const server: State = { open: false, entries: [], status: null, busy: false };

export function useAssistant(): State {
  return useSyncExternalStore(
    (l) => {
      load();
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => (load(), state),
    () => server,
  );
}

let nextId = Date.now();

/** Opens the panel; with a question, asks it straight away. */
export function openAssistant(question?: string) {
  load();
  set({ open: true });
  if (question?.trim()) void ask(question);
}

export const closeAssistant = () => set({ open: false });

export function newConversation() {
  if (state.busy) return;
  set({ entries: [], status: null });
}

const history = (entries: Entry[]): AssistantTurn[] => entries.filter((e) => !(e.role === "assistant" && e.failed)).map((e) => ({ role: e.role, content: e.text.slice(0, 1500) }));

/** Sends a question and adds the answer as it arrives (status lines first, then the answer). */
export async function ask(question: string) {
  const text = question.trim().slice(0, 500);
  if (!text || state.busy) return;
  const entries: Entry[] = [...state.entries, { id: nextId++, role: "user", text }];
  set({ entries, busy: true, status: "Thinking…" });
  const fail = (message: string, actions: AssistantAction[] = []) =>
    set({ entries: [...state.entries, { id: nextId++, role: "assistant", text: message, cards: [], actions, failed: true }] });
  try {
    const res = await fetch("/api/assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: history(entries).slice(-10) }),
      credentials: "same-origin",
    });
    if (!res.ok || !res.body) {
      const data = await res.json().catch(() => null);
      fail(typeof data?.error === "string" ? data.error : "Sorry, I couldn't answer just now. Please try again.", data?.person ? [data.person] : []);
      return;
    }
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    let answered = false;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      let nl;
      while ((nl = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, nl);
        buffer = buffer.slice(nl + 1);
        if (!line.trim()) continue;
        const event = JSON.parse(line) as AssistantEvent;
        if (event.type === "status") set({ status: event.text });
        else if (event.type === "answer") {
          answered = true;
          set({ entries: [...state.entries, { id: nextId++, role: "assistant", text: event.text, cards: event.cards, actions: event.actions }] });
        } else if (event.type === "error") {
          answered = true;
          fail(event.text, event.actions);
        }
      }
    }
    if (!answered) fail("Sorry, the answer was cut off. Please try again.");
  } catch {
    fail("You seem to be offline. Please check your connection and try again.");
  } finally {
    set({ busy: false, status: null });
  }
}
