import { pageContentSchema, type PageContent } from "@/lib/content/blocks";

/**
 * Reading the page editor's form. Pure, so it is unit-tested. The blocks travel as JSON in one hidden
 * field (the editor builds them); everything is checked against the same strict rules the shop reads
 * with, and each problem is reported against its own box or block ("block-3").
 */

export type PageFields = Record<string, string>;

/** Far more than 120 full blocks need; anything bigger is refused unread. */
export const MAX_BLOCKS_JSON = 400_000;

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");
const line = (form: FormData, name: string) => str(form.get(name)).replace(/\s+/g, " ").trim();
const int = (v: string) => (/^\d{1,5}$/.test(v) ? Number(v) : NaN);

export function readPageForm(form: FormData): { input: PageContent } | { fields: PageFields } {
  const raw = str(form.get("blocks"));
  let blocks: unknown;
  if (raw.length > MAX_BLOCKS_JSON) return { fields: { blocks: "This page is too long. Split it into two pages or posts." } };
  try {
    blocks = JSON.parse(raw || "[]");
  } catch {
    return { fields: { blocks: "The page's blocks could not be read. Reload the editor and try again." } };
  }

  const coverKey = line(form, "coverKey");
  const candidate = {
    title: line(form, "title"),
    intro: line(form, "intro"),
    description: line(form, "description"),
    cover: coverKey ? { key: coverKey, width: int(line(form, "coverWidth")), height: int(line(form, "coverHeight")), alt: line(form, "coverAlt") } : null,
    blocks: Array.isArray(blocks) ? blocks.map(tidyBlock) : blocks,
  };

  const parsed = pageContentSchema.safeParse(candidate);
  if (parsed.success) return { input: parsed.data };
  const fields: PageFields = {};
  for (const issue of parsed.error.issues) {
    const [top, index, part] = issue.path.map(String);
    const name =
      top === "blocks" && index !== undefined
        ? `block-${index}`
        : top === "cover"
          ? index === "alt"
            ? "coverAlt"
            : "coverKey"
          : top === "blocks"
            ? "blocks"
            : top;
    const message = name === "coverKey" ? "Upload the cover photo again." : part === "photo" && issue.path[3] !== "alt" ? "Upload the photo again." : tidy(issue.message);
    fields[name] ??= message;
  }
  return { fields };
}

/**
 * Text in blocks loses stray spaces; paragraphs and answers keep their words on one line, list items
 * drop empty lines. Anything that is not a plain object is passed on for the rules to refuse.
 */
function tidyBlock(block: unknown): unknown {
  if (!block || typeof block !== "object" || Array.isArray(block)) return block;
  const b = { ...(block as Record<string, unknown>) };
  for (const key of ["text", "question", "answer", "caption"]) {
    if (typeof b[key] === "string") b[key] = (b[key] as string).replace(/\s+/g, " ").trim();
  }
  if (Array.isArray(b.items)) b.items = b.items.map((i) => (typeof i === "string" ? i.replace(/\s+/g, " ").trim() : i)).filter((i) => i !== "");
  return b;
}

/** "Heading: this is empty…" reads as "This is empty…" next to the block. */
function tidy(message: string) {
  const own = message.replace(/^[A-Za-z ]+: /, "");
  return own.charAt(0).toUpperCase() + own.slice(1);
}
