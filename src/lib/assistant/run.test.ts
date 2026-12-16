import { describe, expect, it, vi } from "vitest";
import { FALLBACK_REPLY } from "./guard";
import type { ChatMessage, Completion, Provider } from "./provider";
import { answer, MAX_ROUNDS, type ToolRunner } from "./run";
import { scriptedReply } from "./script";
import type { AssistantCard } from "./types";

const card = (id: string): AssistantCard => ({ id, slug: id, line: "silver", category: "rings", name: `Ring ${id}`, shape: "ring", material: "925 silver", priceMinor: 450_000, stock: 4, variants: [{ id: `${id}-v`, label: null, stock: 4 }] });

/** A model that plays back the given completions in order and records what it was sent. */
function fakeModel(...steps: Completion[]) {
  const seen: ChatMessage[][] = [];
  const provider: Provider = {
    name: "fake",
    complete: async (messages, tools) => {
      seen.push([...messages]);
      expect(Array.isArray(tools)).toBe(true);
      return steps.shift() ?? { content: "done", toolCalls: [] };
    },
  };
  return { provider, seen };
}

const toolCall = (name: string, args = {}) => ({ id: `c-${name}`, type: "function" as const, function: { name, arguments: JSON.stringify(args) } });

const search: ToolRunner = async (name) =>
  name === "search_pieces"
    ? { forModel: JSON.stringify({ pieces: [{ id: "a", price: "Rs 4,500" }] }), cards: [card("a"), card("b")], actions: [] }
    : { forModel: JSON.stringify({ shown: "whatsapp" }), cards: [], actions: [{ kind: "whatsapp", href: "https://wa.me/923000000000" }] };

describe("answer", () => {
  it("runs tools, then shows the reply with cards from the tools", async () => {
    const { provider, seen } = fakeModel({ content: null, toolCalls: [toolCall("search_pieces", { query: "ring" })] }, { content: "This ring is Rs 4,500.", toolCalls: [] });
    const emit = vi.fn();
    const out = await answer([{ role: "user", content: "silver ring" }], { provider, tools: [], runTool: search, emit });
    expect(out.text).toBe("This ring is Rs 4,500.");
    expect(out.cards.map((c) => c.id)).toEqual(["a", "b"]);
    expect(emit).toHaveBeenCalledWith({ type: "status", text: "Looking through the pieces…" });
    // The model saw the system prompt, the question, its tool call and the tool's answer.
    expect(seen[1].map((m) => m.role)).toEqual(["system", "user", "system", "assistant", "tool"]);
  });

  it("tells the model the shopper's language, and answers a blocked reply in it", async () => {
    const { provider, seen } = fakeModel({ content: null, toolCalls: [toolCall("search_pieces")] }, { content: "Sirf Rs 999!", toolCalls: [] });
    const out = await answer([{ role: "user", content: "chandi ki anguthi dikhao" }], { provider, tools: [], runTool: search });
    expect(seen[0].at(-1)).toMatchObject({ role: "system", content: expect.stringContaining("Roman Urdu") });
    expect(out.text).toMatch(/^Main iski pakki tafseel/);
  });

  it("replaces a reply with an invented price", async () => {
    const { provider } = fakeModel({ content: null, toolCalls: [toolCall("search_pieces")] }, { content: "Only Rs 3,999 today!", toolCalls: [] });
    const out = await answer([{ role: "user", content: "ring" }], { provider, tools: [], runTool: search });
    expect(out.text).toBe(FALLBACK_REPLY);
    expect(out.blocked).toEqual(["3999"]);
    expect(out.cards).toHaveLength(2);
  });

  it("keeps buttons from tools and stops after the round limit", async () => {
    const loops = Array.from({ length: MAX_ROUNDS }, () => ({ content: null, toolCalls: [toolCall("talk_to_person")] }));
    const { provider, seen } = fakeModel(...loops);
    const out = await answer([{ role: "user", content: "help" }], { provider, tools: [], runTool: search });
    expect(seen).toHaveLength(MAX_ROUNDS);
    expect(out.actions).toEqual([{ kind: "whatsapp", href: "https://wa.me/923000000000" }]);
    expect(out.rounds).toBe(MAX_ROUNDS);
  });

  it("sends only recent turns", async () => {
    const { provider, seen } = fakeModel({ content: "Hi", toolCalls: [] });
    const turns = Array.from({ length: 15 }, (_, i) => ({ role: (i % 2 ? "assistant" : "user") as "user" | "assistant", content: `m${i}` }));
    await answer(turns, { provider, tools: [], runTool: search });
    expect(seen[0]).toHaveLength(12); // system + 10 turns + the language note
  });
});

describe("scriptedReply", () => {
  it("reads the question past the language note, as the real loop sends it", async () => {
    const out = await answer([{ role: "user", content: "where is my order" }], { provider: { name: "script", complete: async (m) => scriptedReply(m) }, tools: [], runTool: search });
    expect(out.actions).toEqual([{ kind: "whatsapp", href: "https://wa.me/923000000000" }]);
  });

  const ask = (content: string) => scriptedReply([{ role: "user", content }]).toolCalls[0]?.function;
  it("picks tools from keywords", () => {
    expect(ask("Where is my order?")).toMatchObject({ name: "track_order" });
    expect(ask("Gift under Rs 5,000")).toMatchObject({ name: "gift_ideas", arguments: JSON.stringify({ edit: "under-rs-5000" }) });
    expect(ask("delivery to lahore")).toMatchObject({ name: "delivery", arguments: JSON.stringify({ city: "Lahore" }) });
    expect(ask("show me jhumka")).toMatchObject({ name: "search_pieces", arguments: JSON.stringify({ query: "jhumka" }) });
  });
  it("words a reply only from the tool's answer", () => {
    const reply = scriptedReply([
      { role: "user", content: "delivery" },
      { role: "assistant", content: null, tool_calls: [toolCall("delivery")] },
      { role: "tool", tool_call_id: "c-delivery", content: JSON.stringify({ fee: "Rs 250", working_days: "2 to 5", free_delivery: "free on orders of Rs 5,000 or more" }) },
    ]);
    expect(reply.content).toBe("Delivery is Rs 250 and takes 2 to 5 working days, free on orders of Rs 5,000 or more. You pay cash on delivery.");
  });
});
