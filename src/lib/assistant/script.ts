import type { ChatMessage, Completion } from "./provider";

/**
 * A stand-in model for tests and local work without a key: picks a tool from keywords, then words
 * a reply from what the tool returned. Deterministic, so end-to-end tests can rely on it. Saying
 * "make up a price" makes it invent one, to prove the number guard catches it.
 */

const call = (name: string, args: Record<string, unknown> = {}): Completion => ({
  content: null,
  toolCalls: [{ id: `call_${name}`, type: "function", function: { name, arguments: JSON.stringify(args) } }],
});

function firstTool(text: string): Completion {
  const t = text.toLowerCase();
  if (/make up a price/.test(t)) return { content: "Today only, every piece is Rs 1,111 with 40% off!", toolCalls: [] };
  if (/\b(track|parcel|where is my order|order kahan)\b/.test(t)) return call("track_order");
  if (/\b(person|human|insaan|whatsapp|complain)/.test(t)) return call("talk_to_person", { reason: "asked for a person" });
  if (/\b(size|naap)\b/.test(t)) return call("shop_info", { topic: "size_guide" });
  if (/\b(deliver|delivery|shipping)\b/.test(t)) {
    const city = /lahore|karachi|islamabad|rawalpindi|multan|faisalabad|peshawar/.exec(t)?.[0];
    return call("delivery", city ? { city: city[0].toUpperCase() + city.slice(1) } : {});
  }
  if (/\b(tarnish|clean|care)\b/.test(t)) return call("shop_info", { topic: "care" });
  if (/\b(gift|tohfa)/.test(t)) return call("gift_ideas", { edit: /5,?000/.test(t) ? "under-rs-5000" : /3,?000/.test(t) ? "under-rs-3000" : "for-her" });
  return call("search_pieces", { query: text.replace(/^(show me|find|dikhao|mujhe)\s+/i, "").slice(0, 60) });
}

function wordReply(tool: string, out: Record<string, unknown>): string {
  if (out.error) return "I couldn't find that. Could you try other words?";
  switch (tool) {
    case "search_pieces":
    case "gift_ideas":
      return Number(out.shown) > 0 ? `Here are some pieces I found. Tap one to see it, or add it to your bag here.` : "I couldn't find pieces matching that. Try a broader word like rings or earrings.";
    case "delivery":
      return `Delivery${out.city ? ` to ${out.city}` : ""} is ${out.fee} and takes ${out.working_days} working days, ${out.free_delivery}. You pay cash on delivery.`;
    case "shop_info":
      return out.rings ? "Rings come in US sizes. Measure a ring that fits you and compare it with the [size guide](/size-guide)." : `Here is what our ${String(out.page).slice(1)} page says. See [the full page](${out.page}).`;
    case "track_order":
      return "You can check your order with its number and your mobile number below.";
    case "talk_to_person":
      return "Our team can help you directly on WhatsApp.";
    default:
      return "Here is what I found.";
  }
}

export function scriptedReply(messages: ChatMessage[]): Completion {
  // The last message that is not a note from the shop (the language note follows the question).
  const last = [...messages].reverse().find((m) => m.role !== "system") ?? messages[messages.length - 1];
  if (last.role === "user") return firstTool(last.content);
  if (last.role === "tool") {
    const asked = [...messages].reverse().find((m) => m.role === "assistant" && m.tool_calls?.length);
    const tool = asked && asked.role === "assistant" ? asked.tool_calls![0].function.name : "";
    let out: Record<string, unknown> = {};
    try {
      out = JSON.parse(last.content);
    } catch {}
    return { content: wordReply(tool, out), toolCalls: [] };
  }
  return { content: "How can I help?", toolCalls: [] };
}
