import { z } from "zod";
import { isInternalHref } from "../homepage";
import { HIDDEN_CHARACTERS } from "../text-rules";

/**
 * The simple block editor's content (plan v2, "Homepage and pages"): content pages and journal posts
 * are a title, an introduction and a list of blocks. Pure, so the dashboard, the shop and the tests
 * share one set of rules; stored values are always read back through `parsePageContent`.
 *
 * Text inside blocks may use a little formatting, and nothing else (never HTML):
 *   **bold**   `code`   [words](/a-page-on-the-shop | https://… | mailto:…)
 * and placeholders for live shop numbers, like {delivery_fee}, filled in when the page is shown.
 */

export const PAGE_LIMITS = {
  title: 90,
  intro: 300,
  description: 200,
  blocks: 120,
  heading: 120,
  text: 3000,
  items: 30,
  item: 600,
  question: 200,
  answer: 2000,
  caption: 200,
  alt: 200,
  href: 300,
} as const;

/** Live numbers a page can quote. The shop fills them in, so pages never go out of date. */
export const PLACEHOLDERS = {
  delivery_fee: "The standard delivery fee (cities in no delivery zone), like Rs 250",
  delivery_fees: "Delivery fees by city, like: Rs 150 in Lahore, and Rs 250 everywhere else",
  delivery_days: "Usual working days for delivery, like 2 to 5",
  free_delivery_over: "Orders this size or more deliver free, like Rs 5,000",
  exchange_days: "Days after delivery a piece can come back, like 7",
  hold_minutes: "Minutes checkout holds pieces, like 15",
  visit_days: "Days visit records are kept, like 400",
} as const;
export type Placeholder = keyof typeof PLACEHOLDERS;
export type PlaceholderValues = Record<Placeholder, string>;

/** Photo keys come only from the page photo upload: `pages/` and the random name it makes. */
export const PAGE_PHOTO_KEY = /^pages\/[a-z0-9]{12}$/;

// ─── Links and inline formatting ─────────────────────────────────────────────

/** A link in page text: a page on this shop, another website over https, or an email address. */
export function isAllowedHref(href: string) {
  if (href.length > PAGE_LIMITS.href || HIDDEN_CHARACTERS.test(href) || /\s/.test(href)) return false;
  if (href.startsWith("/")) return isInternalHref(href);
  if (href.startsWith("mailto:")) return /^mailto:[^@\s/?#]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(href);
  if (!href.startsWith("https://")) return false;
  try {
    const url = new URL(href);
    return url.protocol === "https:" && !url.username && !url.password && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname);
  } catch {
    return false;
  }
}

export const isExternalHref = (href: string) => !href.startsWith("/");

export type Inline = { t: "text"; v: string } | { t: "strong"; c: Inline[] } | { t: "code"; v: string } | { t: "link"; href: string; c: Inline[] };

const LINK = /^\[([^\]\n]+)\]\(([^)\s]+)\)/;

/**
 * Text with **bold**, `code` and [links](href) as a small tree. Markers without a partner stay as
 * plain text, so nothing a person types can break the page. Links are not checked here.
 */
export function parseInline(text: string, depth = 0): Inline[] {
  const out: Inline[] = [];
  let plain = "";
  const flush = () => {
    if (plain) out.push({ t: "text", v: plain });
    plain = "";
  };
  for (let i = 0; i < text.length; ) {
    const rest = text.slice(i);
    if (depth < 3 && rest.startsWith("**")) {
      const end = text.indexOf("**", i + 2);
      if (end > i + 2) {
        flush();
        out.push({ t: "strong", c: parseInline(text.slice(i + 2, end), depth + 1) });
        i = end + 2;
        continue;
      }
    }
    if (rest.startsWith("`")) {
      const end = text.indexOf("`", i + 1);
      if (end > i + 1) {
        flush();
        out.push({ t: "code", v: text.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    if (depth < 3 && rest.startsWith("[")) {
      const m = LINK.exec(rest);
      if (m) {
        flush();
        out.push({ t: "link", href: m[2], c: parseInline(m[1], depth + 1) });
        i += m[0].length;
        continue;
      }
    }
    plain += text[i];
    i += 1;
  }
  flush();
  return out;
}

/** Every link address in a piece of text. */
export function linksIn(text: string): string[] {
  const walk = (nodes: Inline[]): string[] => nodes.flatMap((n) => (n.t === "link" ? [n.href, ...walk(n.c)] : n.t === "strong" ? walk(n.c) : []));
  return walk(parseInline(text));
}

/** The words without formatting, for search engines and link previews. */
export function plainText(text: string): string {
  const walk = (nodes: Inline[]): string => nodes.map((n) => (n.t === "text" || n.t === "code" ? n.v : walk(n.c))).join("");
  return walk(parseInline(text));
}

const PLACEHOLDER = /\{([a-z_]+)\}/g;

export const placeholdersIn = (text: string) => [...text.matchAll(PLACEHOLDER)].map((m) => m[1]);

/** Puts the live numbers in. Unknown names are left as typed (saving refuses them anyway). */
export function fillPlaceholders(text: string, values: PlaceholderValues) {
  return text.replace(PLACEHOLDER, (whole, name: string) => (Object.hasOwn(values, name) ? values[name as Placeholder] : whole));
}

// ─── Blocks ──────────────────────────────────────────────────────────────────

/** Formatted text: length, no hidden characters, known placeholders, safe links. */
const rich = (max: number, label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label}: this is empty. Type something or remove the block.`)
    .max(max, `${label}: keep it under ${max + 1} characters.`)
    .refine((s) => !HIDDEN_CHARACTERS.test(s), `${label}: remove hidden characters.`)
    .refine((s) => placeholdersIn(s).every((p) => Object.hasOwn(PLACEHOLDERS, p)), {
      message: `${label}: use only the listed placeholders, like {delivery_fee}.`,
    })
    .refine((s) => linksIn(s).every(isAllowedHref), {
      message: `${label}: links must be a page on this shop (like /shipping), a web address starting with https://, or mailto:.`,
    });

const plain = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label}: keep it under ${max + 1} characters.`)
    .refine((s) => !HIDDEN_CHARACTERS.test(s), `${label}: remove hidden characters.`);

export const pagePhotoSchema = z
  .object({
    key: z.string().regex(PAGE_PHOTO_KEY),
    width: z.number().int().min(1).max(20_000),
    height: z.number().int().min(1).max(20_000),
    alt: plain(PAGE_LIMITS.alt, "Photo description").min(1, "Photo description: this is needed."),
  })
  .strict();

export const blockSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("heading"), text: rich(PAGE_LIMITS.heading, "Heading") }).strict(),
  z.object({ type: z.literal("paragraph"), text: rich(PAGE_LIMITS.text, "Paragraph") }).strict(),
  z.object({ type: z.literal("note"), text: rich(PAGE_LIMITS.item, "Small print") }).strict(),
  z
    .object({
      type: z.literal("list"),
      ordered: z.boolean(),
      items: z.array(rich(PAGE_LIMITS.item, "List item")).min(1, "List: add at least one item.").max(PAGE_LIMITS.items),
    })
    .strict(),
  z.object({ type: z.literal("question"), question: rich(PAGE_LIMITS.question, "Question"), answer: rich(PAGE_LIMITS.answer, "Answer") }).strict(),
  z.object({ type: z.literal("image"), photo: pagePhotoSchema, caption: plain(PAGE_LIMITS.caption, "Caption") }).strict(),
]);

export type Block = z.infer<typeof blockSchema>;
export type BlockType = Block["type"];
export type PagePhoto = z.infer<typeof pagePhotoSchema>;

export const pageContentSchema = z
  .object({
    title: plain(PAGE_LIMITS.title, "Title").min(1, "Title: this is needed."),
    intro: plain(PAGE_LIMITS.intro, "Introduction").refine((s) => placeholdersIn(s).every((p) => Object.hasOwn(PLACEHOLDERS, p)), {
      message: "Introduction: use only the listed placeholders, like {delivery_fee}.",
    }),
    description: plain(PAGE_LIMITS.description, "Search description"),
    cover: pagePhotoSchema.nullable(),
    blocks: z.array(blockSchema).max(PAGE_LIMITS.blocks, `A page can have up to ${PAGE_LIMITS.blocks} blocks.`),
  })
  .strict();

export type PageContent = z.infer<typeof pageContentSchema>;

/** A stored value as page content, or null when it is missing or does not fit the rules. */
export function parsePageContent(value: unknown): PageContent | null {
  const parsed = pageContentSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Photo keys a version of a page uses, for removing files nobody shows any more. */
export function pagePhotoKeys(content: PageContent | null): string[] {
  if (!content) return [];
  return [...(content.cover ? [content.cover.key] : []), ...content.blocks.flatMap((b) => (b.type === "image" ? [b.photo.key] : []))];
}

/** Search-engine answers for a page's questions (FAQPage structured data). */
export function faqStructuredData(blocks: Block[], values: PlaceholderValues) {
  const questions = blocks.filter((b): b is Extract<Block, { type: "question" }> => b.type === "question");
  if (questions.length === 0) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: questions.map((q) => ({
      "@type": "Question",
      name: plainText(fillPlaceholders(q.question, values)),
      acceptedAnswer: { "@type": "Answer", text: plainText(fillPlaceholders(q.answer, values)) },
    })),
  };
}

// ─── Writing pages as text (the built-in pages) ──────────────────────────────

/**
 * Blocks from a short text format, used to write the built-in pages readably:
 *   ## Heading        - bullet       1. numbered       ! small print
 *   ? Question        (the next lines are its answer)
 * Anything else is a paragraph; a blank line ends a paragraph, list or answer.
 */
export function blocksFromText(source: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  let list: Extract<Block, { type: "list" }> | null = null;
  let question: Extract<Block, { type: "question" }> | null = null;
  const end = () => {
    if (para.length) blocks.push({ type: "paragraph", text: para.join(" ") });
    if (list) blocks.push(list);
    if (question) blocks.push({ ...question, answer: question.answer.trim() });
    para = [];
    list = null;
    question = null;
  };
  for (const raw of source.split("\n")) {
    const line = raw.trim();
    if (!line) {
      end();
      continue;
    }
    if (question) {
      question.answer += ` ${line}`;
      continue;
    }
    const bullet = /^- (.+)$/.exec(line);
    const numbered = /^\d+\. (.+)$/.exec(line);
    if (bullet || numbered) {
      const ordered = Boolean(numbered);
      if (!list || list.ordered !== ordered || para.length) {
        end();
        list = { type: "list", ordered, items: [] };
      }
      list.items.push((bullet ?? numbered)![1]);
      continue;
    }
    if (line.startsWith("## ")) {
      end();
      blocks.push({ type: "heading", text: line.slice(3) });
    } else if (line.startsWith("! ")) {
      end();
      blocks.push({ type: "note", text: line.slice(2) });
    } else if (line.startsWith("? ")) {
      end();
      question = { type: "question", question: line.slice(2), answer: "" };
    } else {
      if (list) end();
      para.push(line);
    }
  }
  end();
  return blocks;
}

// ─── Journal addresses ───────────────────────────────────────────────────────

export const JOURNAL_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const isJournalSlug = (slug: string) => slug.length <= 80 && JOURNAL_SLUG.test(slug);

/** The published version from a page row's columns, read back through the rules. */
export const publishedFromColumns = (row: { title: string; intro: string; description: string; cover: unknown; blocks: unknown }) =>
  parsePageContent({ title: row.title, intro: row.intro, description: row.description, cover: row.cover ?? null, blocks: row.blocks });
