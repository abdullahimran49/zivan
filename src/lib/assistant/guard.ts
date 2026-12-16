/**
 * The assistant's last line of defence: the model words answers, but it never decides a fact.
 * Every number in a reply (prices, fees, days, sizes, percentages) must appear in what the shop's
 * own tools returned this turn, or in what the shopper typed. A reply with any other number is not
 * shown; the shopper gets a fixed answer and the product cards drawn from live data instead.
 * Links are kept only when they stay on the shop. Pure, so the rules are tested without a model.
 */
import type { Lang } from "./language";

/** Eastern Arabic and Urdu (Extended Arabic-Indic) digits, as Latin digits. */
export function latinDigits(text: string) {
  return text.replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 0xf));
}

/**
 * Every number in a text, normalised: thousands separators dropped ("Rs 4,500" → "4500"), trailing
 * zero decimals dropped ("57.0" → "57"). Digits inside words (a SKU, "s925") count as numbers too.
 */
export function numbersIn(text: string): string[] {
  const found = latinDigits(text).match(/\d{1,3}(?:,\d{2,3})+(?:\.\d+)?|\d+(?:\.\d+)?/g) ?? [];
  return found.map((n) => {
    const plain = n.replace(/,/g, "");
    return plain.includes(".") ? plain.replace(/\.?0+$/, "") : plain.replace(/^0+(?=\d)/, "");
  });
}

/** Small counts a reply may always use ("2 pieces", "1 of them") without a source. */
const ALWAYS = new Set(["0", "1", "2", "3"]);

/** Numbers in the reply that no source backs. Empty means the reply may be shown. */
/** "2k", "5 hazar" and "1 lakh" as shoppers write budgets, as the plain numbers a reply would use. */
export function shorthandAmounts(text: string): string[] {
  const out: string[] = [];
  for (const [, n, unit] of latinDigits(text).matchAll(/(\d+(?:\.\d+)?)\s*(k|hazar|hazaar|thousand|lakh|lac)\b/gi)) {
    out.push(String(Math.round(Number(n) * (/^la/i.test(unit) ? 100_000 : 1000))));
  }
  return out;
}

export function unbackedNumbers(reply: string, sources: string[]): string[] {
  const allowed = new Set([...sources.flatMap(numbersIn), ...sources.flatMap(shorthandAmounts)]);
  // "1500" in a tool's paisa or a plain figure also backs "1,500"; both are normalised the same way.
  return [...new Set(numbersIn(reply).filter((n) => !ALWAYS.has(n) && !allowed.has(n)))];
}

/** The shop's public sections. A link elsewhere (a made-up "/whatsapp", another site) stays as text. */
const SECTIONS = new Set(["", "silver", "fashion", "new", "sets", "gifts", "collections", "search", "track", "bag", "wishlist", "account", "journal", "shipping", "returns", "size-guide", "care", "faq", "about", "contact", "privacy", "terms"]);

/** Paths on the shop a reply may link to: a real section, in a safe shape. */
export const isShopPath = (href: string) => /^\/(?!\/)[A-Za-z0-9\-._~/?=&%#]*$/.test(href) && SECTIONS.has(href.slice(1).split(/[/?#]/)[0]);

/**
 * The reply as it may be shown: markdown links to other sites become their text, bare web
 * addresses are removed, and the length is capped.
 */
export function cleanReply(reply: string, maxChars = 1200) {
  const text = reply
    .replace(/\[([^\]]{1,120})\]\(([^)\s]{1,300})\)/g, (_, label: string, href: string) => (isShopPath(href) ? `[${label}](${href})` : label))
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, "")
    .replace(/<[^>]*>/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text.length > maxChars ? `${text.slice(0, maxChars).replace(/\s+\S*$/, "")}…` : text;
}

/** What the shopper sees when a reply cannot be trusted, in their language. Short, true, and points somewhere useful. */
export const FALLBACKS: Record<Lang, { cards: string; none: string }> = {
  en: {
    cards: "I couldn't confirm the exact details for that, so I won't guess. Live prices and stock are on the pieces below, and our team can confirm anything else on WhatsApp.",
    none: "I couldn't confirm the exact details for that, so I won't guess. Our team can answer on WhatsApp, or you can check our [shipping](/shipping), [returns](/returns) and [size guide](/size-guide) pages.",
  },
  roman: {
    cards: "Main iski pakki tafseel confirm nahi kar saka, is liye andaza nahi lagaunga. Neeche pieces par live price aur stock hai, aur baqi sawalon ke liye hamari team WhatsApp par madad kar sakti hai.",
    none: "Main iski pakki tafseel confirm nahi kar saka, is liye andaza nahi lagaunga. Hamari team WhatsApp par jawab de sakti hai, ya aap hamare [shipping](/shipping), [returns](/returns) aur [size guide](/size-guide) pages dekh sakte hain.",
  },
  urdu: {
    cards: "میں اس کی درست تفصیل کی تصدیق نہیں کر سکا، اس لیے اندازہ نہیں لگاؤں گا۔ نیچے دیے گئے پیسز پر قیمت اور اسٹاک تازہ ترین ہیں، اور باقی سوالات کے لیے ہماری ٹیم واٹس ایپ پر مدد کر سکتی ہے۔",
    none: "میں اس کی درست تفصیل کی تصدیق نہیں کر سکا، اس لیے اندازہ نہیں لگاؤں گا۔ ہماری ٹیم واٹس ایپ پر جواب دے سکتی ہے، یا آپ ہمارے [shipping](/shipping)، [returns](/returns) اور [size guide](/size-guide) صفحات دیکھ سکتے ہیں۔",
  },
};

export const FALLBACK_REPLY = FALLBACKS.en.cards;
export const FALLBACK_NO_CARDS = FALLBACKS.en.none;

/** Whether a reply is one of the fixed answers (for the evaluation and logs). */
export const isFallback = (text: string) => Object.values(FALLBACKS).some((f) => text === f.cards || text === f.none);

/** The reply to show: the model's own, cleaned, or the fallback when it states an unbacked number. */
export function guardReply(reply: string, sources: string[], hasCards: boolean, lang: Lang = "en"): { text: string; blocked: string[] } {
  const text = cleanReply(reply);
  const blocked = unbackedNumbers(text, sources);
  if (blocked.length || !text) return { text: hasCards ? FALLBACKS[lang].cards : FALLBACKS[lang].none, blocked };
  return { text, blocked };
}
