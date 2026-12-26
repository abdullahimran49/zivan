import "server-only";
import { getGiftPieces, getLiveProductsByIds, getProducts, searchProducts } from "@/lib/catalog";
import { categories, lines, materialLine, productHref, type CatalogProduct, type Line } from "@/lib/catalog-types";
import { contactFrom, whatsappLink } from "@/lib/contact";
import { fillPlaceholders, plainText, type Block } from "@/lib/content/blocks";
import { EXCHANGE_RULES } from "@/lib/exchanges/rules";
import { GIFT_EDITS } from "@/lib/gifts";
import { formatPKR, rupees } from "@/lib/money";
import { getContentPage, getPlaceholderValues } from "@/lib/page-content";
import { cleanQuery } from "@/lib/search";
import { getStoreSettings } from "@/lib/settings";
import { CHAIN_LENGTHS, RING_SIZES } from "@/lib/size-guide";
import { cityFee, daysFor, daysText, shopperDelivery, zoneFor } from "@/lib/store-settings";
import type { ToolSpec } from "./provider";
import { ASSISTANT_LIMITS, type AssistantAction, type AssistantCard } from "./types";

/**
 * The assistant's tools: read-only windows on the shop's live data. The model may only ask; these
 * functions answer from the catalog, settings and published pages, so every fact it can state comes
 * from here (and `guard.ts` refuses any number that does not). Nothing here writes, places orders,
 * reads customers or orders, or sees discount codes.
 */

const CATEGORY_SLUGS = categories.map((c) => c.slug);
const TOPICS = ["shipping", "returns", "care", "faq", "about", "privacy", "terms", "size_guide"] as const;
type Topic = (typeof TOPICS)[number];

export const TOOL_SPECS: ToolSpec[] = [
  {
    type: "function",
    function: {
      name: "search_pieces",
      description:
        "Find live pieces in the ZIVAN catalog. Use for any request to see, find or recommend jewelry. Write the query in Latin letters, in English or Roman Urdu (jhumka, kara, payal, bali, chandi); translate Urdu script first (جھمکے → jhumka, انگوٹھی → ring). Returns at most 6 pieces with live price and stock; the shop shows them as cards with photos.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Words to search for, e.g. 'silver hoops', 'jhumka', 'pendant zircon'. Leave out to browse by filters only." },
          line: { type: "string", enum: ["silver", "fashion"], description: "silver = 925 sterling silver; fashion = plated fashion jewelry." },
          category: { type: "string", enum: CATEGORY_SLUGS },
          max_price_rs: { type: "number", description: "Highest price in rupees." },
          min_price_rs: { type: "number", description: "Lowest price in rupees." },
          in_stock_only: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "piece_details",
      description: "Full details of one piece by its id (from search_pieces or gift_ideas): description, materials, sizes with stock, weight, rating.",
      parameters: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "gift_ideas",
      description: `Pieces from one of the shop's gift edits. Edits: ${GIFT_EDITS.map((e) => `${e.slug} (${e.name})`).join(", ")}.`,
      parameters: {
        type: "object",
        properties: { edit: { type: "string", enum: GIFT_EDITS.map((e) => e.slug) }, max_price_rs: { type: "number", description: "The shopper's budget in rupees, if they gave one." } },
        required: ["edit"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delivery",
      description: "Delivery fee, working days and the free-delivery threshold, for a city in Pakistan or in general. Payment is cash on delivery.",
      parameters: { type: "object", properties: { city: { type: "string", description: "City name, e.g. Lahore. Leave out for the general rule." } }, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "shop_info",
      description:
        "The shop's published policy and help pages: shipping, returns (exchanges and refunds), care (tarnish, cleaning, storage), faq, about (materials, 925 silver, promises), privacy, terms, size_guide (ring sizes and chain lengths).",
      parameters: { type: "object", properties: { topic: { type: "string", enum: [...TOPICS] } }, required: ["topic"], additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "track_order",
      description: "Show the shopper the Track order form. You cannot see orders yourself; use this whenever someone asks where their order is or about an order they placed.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "talk_to_person",
      description: "Show a button to message ZIVAN's team on WhatsApp. Use when the shopper asks for a person, has a complaint, a damaged or wrong piece, a custom order, or a question the tools cannot answer.",
      parameters: { type: "object", properties: { reason: { type: "string" } }, additionalProperties: false },
    },
  },
];

/** What one tool call produced: JSON for the model, plus cards and buttons for the panel. */
export type ToolResult = { forModel: string; cards: AssistantCard[]; actions: AssistantAction[] };

const result = (data: unknown, cards: AssistantCard[] = [], actions: AssistantAction[] = []): ToolResult => ({ forModel: JSON.stringify(data), cards, actions });

export function toCard(p: CatalogProduct): AssistantCard {
  const photo = p.photos?.[0];
  return {
    id: p.id,
    slug: p.slug,
    line: p.line,
    category: p.category,
    name: p.name,
    shape: p.shape,
    material: materialLine(p.facets) || p.material,
    priceMinor: p.priceMinor,
    compareAtMinor: p.compareAtMinor,
    priceFrom: p.priceFrom,
    stock: p.stock,
    photo: photo ? { key: photo.key, alt: photo.alt } : undefined,
    variants: p.sizes ?? p.variants.map(({ id, label, stock, priceMinor }) => ({ id, label, stock, priceMinor })),
    optionName: p.optionName === "Ring size" ? "Size" : p.optionName,
  };
}

const stockText = (stock: number) => (stock === 0 ? "sold out" : stock <= 3 ? `only ${stock} left` : "in stock");

/** A piece as the model sees it: enough to describe and compare, all of it public. */
function brief(p: CatalogProduct) {
  return {
    id: p.id,
    name: p.name,
    line: lines[p.line].name,
    category: p.category,
    price: `${p.priceFrom ? "from " : ""}${formatPKR(p.priceMinor)}`,
    ...(p.compareAtMinor ? { was: formatPKR(p.compareAtMinor) } : {}),
    stock: stockText(p.stock),
    material: materialLine(p.facets) || p.material,
    ...(p.sizes ? { [p.optionName === "Colour" ? "colours" : "sizes"]: p.sizes.map((s) => `${s.label}${p.priceFrom ? `, ${formatPKR(s.priceMinor)}` : ""}${s.stock > 0 ? "" : " (sold out)"}`) } : {}),
    link: productHref(p),
  };
}

const str = (v: unknown, max = 80) => (typeof v === "string" ? v.trim().slice(0, max) : undefined);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 10_000_000 ? v : undefined);

function piecesResult(pieces: CatalogProduct[], total: number, note?: string): ToolResult {
  // In-stock pieces first; a list of sold-out pieces helps no one.
  const ordered = [...pieces.filter((p) => p.stock > 0), ...pieces.filter((p) => p.stock === 0)].slice(0, ASSISTANT_LIMITS.cards);
  return result({ found: total, shown: ordered.length, ...(note ? { note } : {}), pieces: ordered.map(brief) }, ordered.map(toCard));
}

async function searchPieces(args: Record<string, unknown>): Promise<ToolResult> {
  const query = cleanQuery(args.query);
  const line = args.line === "silver" || args.line === "fashion" ? (args.line as Line) : undefined;
  const category = typeof args.category === "string" && CATEGORY_SLUGS.includes(args.category) ? args.category : undefined;
  const max = num(args.max_price_rs);
  const min = num(args.min_price_rs);
  let pool = query ? (await searchProducts(query)).products : (await Promise.all((line ? [line] : (["silver", "fashion"] as Line[])).map((l) => getProducts(l, category)))).flat();
  // Search needs every word to match. Shoppers describe ("a minimal everyday necklace", "chandi ki
  // anguthi"), so when nothing matches them all, offer the pieces that match the most words.
  let partial = false;
  if (query && pool.length === 0) {
    const words = [...new Set(query.toLowerCase().split(/\s+/).filter((w) => w.length >= 3))].slice(0, 6);
    const hits = new Map<string, { p: CatalogProduct; n: number }>();
    for (const w of words) for (const p of (await searchProducts(w)).products) hits.set(p.id, { p, n: (hits.get(p.id)?.n ?? 0) + 1 });
    pool = [...hits.values()].sort((a, b) => b.n - a.n).map((h) => h.p);
    partial = pool.length > 0;
  }
  const matches = pool.filter(
    (p) =>
      (!line || p.line === line) &&
      (!category || p.category === category) &&
      (max === undefined || p.priceMinor <= rupees(max)) &&
      (min === undefined || p.priceMinor >= rupees(min)) &&
      (!args.in_stock_only || p.stock > 0),
  );
  const note =
    matches.length === 0
      ? "Nothing matches. Suggest a broader search or different words; do not invent pieces."
      : partial
        ? "No piece matches every word; these match some of them. Say they are the closest matches."
        : undefined;
  return piecesResult(matches, matches.length, note);
}

async function pieceDetails(args: Record<string, unknown>): Promise<ToolResult> {
  const id = str(args.id, 40);
  const [p] = id ? await getLiveProductsByIds([id]) : [];
  if (!p) return result({ error: "No live piece has that id." });
  return result(
    {
      ...brief(p),
      description: p.description.slice(0, 500),
      ...(p.facets.metal ? { metal: p.facets.metal } : {}),
      ...(p.facets.plating ? { plating: p.facets.plating } : {}),
      ...(p.facets.stone ? { stone: p.facets.stone } : {}),
      nickel_free: p.facets.nickelFree,
      ...(p.weightMg ? { silver_weight: `${(p.weightMg / 1000).toFixed(2).replace(/\.?0+$/, "")} g` } : {}),
      ...(p.rating && p.reviewCount ? { rating: `${p.rating.toFixed(1)} from ${p.reviewCount} reviews` } : {}),
    },
    [toCard(p)],
  );
}

async function giftIdeas(args: Record<string, unknown>): Promise<ToolResult> {
  const edit = GIFT_EDITS.find((e) => e.slug === args.edit);
  if (!edit) return result({ error: "Unknown gift edit." });
  const max = num(args.max_price_rs);
  const pieces = ((await getGiftPieces(edit.slug)) ?? []).filter((p) => max === undefined || p.priceMinor <= rupees(max));
  return piecesResult(pieces, pieces.length, `${edit.title}: ${edit.intro} Page: /gifts/${edit.slug}`);
}

async function delivery(args: Record<string, unknown>): Promise<ToolResult> {
  const settings = await getStoreSettings();
  const d = shopperDelivery(settings.delivery);
  const city = str(args.city, 60);
  const free = d.freeOverMinor > 0 ? `free on orders of ${formatPKR(d.freeOverMinor)} or more` : "every order is delivered free";
  const feeText = (minor: number) => (d.freeOverMinor === 0 ? "free" : formatPKR(minor)); // 0: every order ships free
  const payment = "Cash on delivery: the shopper pays the courier when the parcel arrives.";
  if (!city) return result({ fee: feeText(d.standardFeeMinor), working_days: daysText(d.standardDays), free_delivery: free, payment, note: "Some cities have their own fee and days; ask for the city.", page: "/shipping" });
  // The city's fee before the free-delivery size (not an empty bag's, which is nothing).
  return result({ city, fee: feeText(cityFee(city, d)), working_days: daysText(daysFor(city, d)), free_delivery: free, payment, city_has_own_rate: zoneFor(city, d) !== null, page: "/shipping" });
}

/** A page's blocks as plain text with live numbers filled in. */
function pageText(blocks: Block[], values: Awaited<ReturnType<typeof getPlaceholderValues>>) {
  const fill = (t: string) => plainText(fillPlaceholders(t, values));
  return blocks
    .map((b) => {
      switch (b.type) {
        case "heading":
          return `## ${fill(b.text)}`;
        case "paragraph":
        case "note":
          return fill(b.text);
        case "list":
          return b.items.map((i) => `- ${fill(i)}`).join("\n");
        case "question":
          return `Q: ${fill(b.question)}\nA: ${fill(b.answer)}`;
        default:
          return "";
      }
    })
    .filter(Boolean)
    .join("\n");
}

async function shopInfo(args: Record<string, unknown>): Promise<ToolResult> {
  const topic = TOPICS.find((t) => t === args.topic) as Topic | undefined;
  if (!topic) return result({ error: "Unknown topic." });
  if (topic === "size_guide") {
    return result({
      rings: "US sizes. " + RING_SIZES.map((r) => `Size ${r.size}: inside diameter ${r.diameter} mm, circumference ${r.circumference} mm`).join("; "),
      chains: CHAIN_LENGTHS.map((c) => `${c.length}: ${c.sits}`).join("; "),
      how_to_measure: "Measure the inside of a ring that fits, or wrap a paper strip round the finger; a printable sizer is on the page.",
      exchange_days: `A wrong size can be exchanged within ${EXCHANGE_RULES.windowDays} days of delivery if unworn.`,
      page: "/size-guide",
    });
  }
  const [page, values] = await Promise.all([getContentPage(topic), getPlaceholderValues()]);
  if (!page) return result({ error: "That page is not available." });
  return result({ title: page.title, intro: plainText(fillPlaceholders(page.intro, values)), text: pageText(page.blocks, values).slice(0, 2500), page: `/${topic}` });
}

async function talkToPerson(): Promise<ToolResult> {
  const { whatsapp, hours } = contactFrom((await getStoreSettings()).shop);
  const href = whatsapp ? whatsappLink(whatsapp.e164, "Hello ZIVAN, I have a question from the website.") : null;
  return result(
    whatsapp
      ? { done: true, note_for_you_only: "The shop now shows a WhatsApp button under your reply. Do not repeat this note; tell the shopper, in their language, that the team can help there.", ...(hours ? { team_hours: hours } : {}) }
      : { done: true, note_for_you_only: "The shop now shows a Contact us button under your reply. Do not repeat this note; tell the shopper, in their language, that the team can help there." },
    [],
    [whatsapp ? { kind: "whatsapp", href } : { kind: "page", href: "/contact", label: "Contact us" }],
  );
}

/** Runs one tool call. Unknown tools and bad arguments come back as errors the model can read. */
export async function runTool(name: string, rawArgs: string): Promise<ToolResult> {
  let args: Record<string, unknown> = {};
  try {
    const parsed = rawArgs ? JSON.parse(rawArgs) : {};
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) args = parsed;
  } catch {
    return result({ error: "Arguments were not valid JSON." });
  }
  switch (name) {
    case "search_pieces":
      return searchPieces(args);
    case "piece_details":
      return pieceDetails(args);
    case "gift_ideas":
      return giftIdeas(args);
    case "delivery":
      return delivery(args);
    case "shop_info":
      return shopInfo(args);
    case "track_order":
      return result({ done: true, note_for_you_only: "The shop now shows a Track your order button under your reply (order number and mobile). You cannot see orders. Do not repeat this note; tell the shopper, in their language, to use the button." }, [], [{ kind: "track" }]);
    case "talk_to_person":
      return talkToPerson();
    default:
      return result({ error: `No tool called ${name}.` });
  }
}
