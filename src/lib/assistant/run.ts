import { guardReply } from "./guard";
import { detectLanguage, LANGUAGE_NOTE } from "./language";
import type { ChatMessage, Provider, ToolSpec } from "./provider";
import { SYSTEM_PROMPT } from "./prompt";
import { ASSISTANT_LIMITS, type AssistantAction, type AssistantCard, type AssistantEvent, type AssistantTurn } from "./types";

/**
 * One answer: the model may call tools for a few rounds, then words a reply. Tool results feed the
 * number guard; cards and buttons come from tools, not from the model. Pure apart from what it is
 * given, so the loop is tested with a fake model and fake tools.
 */

export type ToolRunner = (name: string, args: string) => Promise<{ forModel: string; cards: AssistantCard[]; actions: AssistantAction[] }>;

/** Most model calls in one answer (each round may run several tools). */
export const MAX_ROUNDS = 4;

const STATUS: Record<string, string> = {
  search_pieces: "Looking through the pieces…",
  piece_details: "Checking the details…",
  gift_ideas: "Finding gift ideas…",
  delivery: "Checking delivery…",
  shop_info: "Reading our policies…",
};

export async function answer(
  turns: AssistantTurn[],
  deps: { provider: Provider; tools: ToolSpec[]; runTool: ToolRunner; emit?: (e: AssistantEvent) => void; signal?: AbortSignal },
): Promise<Extract<AssistantEvent, { type: "answer" }> & { blocked: string[]; rounds: number }> {
  // The language is worked out from the question and told to the model plainly (models drift).
  const lang = detectLanguage([...turns].reverse().find((t) => t.role === "user")?.content ?? "");
  const messages: ChatMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...turns.slice(-ASSISTANT_LIMITS.history).map((t) => ({ role: t.role, content: t.content })),
    { role: "system", content: LANGUAGE_NOTE[lang] },
  ];
  // What the guard accepts numbers from: everything the tools said, and what the shopper typed.
  const sources: string[] = turns.filter((t) => t.role === "user").map((t) => t.content);
  const cards = new Map<string, AssistantCard>();
  const actions = new Map<string, AssistantAction>();

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    // On the last round tools are withheld, so the model has to answer with what it has.
    const last = round === MAX_ROUNDS;
    const { content, toolCalls } = await deps.provider.complete(messages, last ? [] : deps.tools, deps.signal);
    if (!toolCalls.length || last) {
      const found = [...cards.values()];
      const { text, blocked } = guardReply(content ?? "", sources, found.length > 0, lang);
      // When the reply names some of the pieces found, the cards show those (in the reply's order), so
      // the words and the cards never disagree; a reply naming none keeps every card.
      const named = found.filter((c) => text.toLowerCase().includes(c.name.toLowerCase())).sort((a, b) => text.toLowerCase().indexOf(a.name.toLowerCase()) - text.toLowerCase().indexOf(b.name.toLowerCase()));
      const shownCards = (named.length ? named : found).slice(0, ASSISTANT_LIMITS.cards);
      return { type: "answer", text, cards: shownCards, actions: [...actions.values()], blocked, rounds: round };
    }
    messages.push({ role: "assistant", content: content ?? null, tool_calls: toolCalls });
    for (const call of toolCalls.slice(0, 4)) {
      const status = STATUS[call.function.name];
      if (status) deps.emit?.({ type: "status", text: status });
      const out = await deps.runTool(call.function.name, call.function.arguments);
      sources.push(out.forModel);
      // The latest search replaces earlier cards: the shopper sees what this answer is about.
      if (out.cards.length && call.function.name !== "piece_details") cards.clear();
      for (const c of out.cards) cards.set(c.id, c);
      for (const a of out.actions) actions.set(a.kind, a);
      messages.push({ role: "tool", tool_call_id: call.id, content: out.forModel });
    }
    // Calls past the fourth get an answer too, so the conversation stays valid for the API.
    for (const call of toolCalls.slice(4)) messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ error: "Too many tools at once." }) });
  }
  throw new Error("unreachable");
}
