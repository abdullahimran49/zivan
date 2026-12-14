/**
 * Products list: quick edits of price and stock, and bulk actions on the pieces ticked (plan v2:
 * "inline edit of price and stock; bulk publish, hide, discount, archive"). Pure, so the list, the
 * server and the tests agree.
 *
 * "Discount" here is a markdown: the price drops by a percentage and the old price shows struck
 * through (compare-at), the way the product editor already does it. Automatic sales and codes stay
 * in Discounts; "Add to collection" lets a sale there cover the pieces ticked here.
 */
import { MAX_STOCK, parseRupees } from "./product-input";
import type { Role } from "@/lib/staff/roles";
import { can } from "@/lib/staff/roles";

export const BULK_ACTIONS = ["publish", "hide", "archive", "restore", "markdown", "endMarkdown", "addToCollection"] as const;
export type BulkAction = (typeof BULK_ACTIONS)[number];

export const bulkActionLabels: Record<BulkAction, string> = {
  publish: "Put live",
  hide: "Hide (back to draft)",
  archive: "Archive",
  restore: "Restore from archive",
  markdown: "Mark down by a percentage",
  endMarkdown: "End markdown (back to the old price)",
  addToCollection: "Add to a collection",
};

/** The most pieces one bulk action changes (a page of the list is 25). */
export const MAX_BULK = 100;
export const MARKDOWN = { min: 5, max: 90 } as const;
/** Marked-down prices are rounded to the nearest Rs 10. */
const ROUND_TO = 10_00;
/** The highest price accepted here: Rs 10,000,000. */
export const MAX_PRICE_MINOR = 10_000_000_00;

const ID = /^[a-z0-9]{10,40}$/;

export function canBulk(role: Role, action: BulkAction) {
  return action === "addToCollection" ? can(role, "catalog.collections") : can(role, "catalog.publish");
}

export type BulkRequest = { action: BulkAction; ids: string[]; percent?: number; collectionId?: string };

/** Reads a bulk request strictly. Errors are written for the person who pressed the button. */
export function parseBulkRequest(raw: { action: unknown; ids: unknown[]; percent?: unknown; collectionId?: unknown }): { ok: true; request: BulkRequest } | { ok: false; error: string } {
  const action = BULK_ACTIONS.find((a) => a === raw.action);
  if (!action) return { ok: false, error: "Choose what to do with the pieces ticked." };
  const ids = [...new Set(raw.ids.filter((id): id is string => typeof id === "string" && ID.test(id)))];
  if (ids.length === 0) return { ok: false, error: "Tick at least one piece first." };
  if (ids.length > MAX_BULK || raw.ids.length > MAX_BULK) return { ok: false, error: `Change up to ${MAX_BULK} pieces at a time.` };
  if (action === "markdown") {
    const percent = typeof raw.percent === "string" && /^\d{1,2}$/.test(raw.percent.trim()) ? Number(raw.percent) : Number.NaN;
    if (!(percent >= MARKDOWN.min && percent <= MARKDOWN.max)) return { ok: false, error: `Enter a markdown from ${MARKDOWN.min}% to ${MARKDOWN.max}%.` };
    return { ok: true, request: { action, ids, percent } };
  }
  if (action === "addToCollection") {
    if (typeof raw.collectionId !== "string" || !ID.test(raw.collectionId)) return { ok: false, error: "Choose a collection." };
    return { ok: true, request: { action, ids, collectionId: raw.collectionId } };
  }
  return { ok: true, request: { action, ids } };
}

/**
 * A variant's price after a markdown of `percent`: the price before any markdown (its compare-at
 * price if it already has one, so markdowns never stack) less the percentage, rounded to Rs 10,
 * at least Rs 10 and below the old price. Null when there is nothing to mark down.
 */
export function markdownVariant(v: { priceMinor: number; compareAtMinor: number | null }, percent: number): { priceMinor: number; compareAtMinor: number } | null {
  const full = v.compareAtMinor && v.compareAtMinor > v.priceMinor ? v.compareAtMinor : v.priceMinor;
  if (full < 2 * ROUND_TO) return null;
  const price = Math.max(ROUND_TO, Math.round((full * (100 - percent)) / 100 / ROUND_TO) * ROUND_TO);
  if (price >= full) return null;
  return { priceMinor: price, compareAtMinor: full };
}

/** Back to the old price; null when the variant is not marked down. */
export function endMarkdownVariant(v: { priceMinor: number; compareAtMinor: number | null }): { priceMinor: number; compareAtMinor: null } | null {
  if (!v.compareAtMinor || v.compareAtMinor <= v.priceMinor) return null;
  return { priceMinor: v.compareAtMinor, compareAtMinor: null };
}

export type QuickRow = { variantId: string; priceMinor: number | null; stock: number; stockWas: number };
export type QuickErrors = Record<string, string>;

/**
 * The quick-edit rows of one piece: price (blank for pieces priced by the silver rate) and stock,
 * keyed by variant id. `stockWas` is what the list showed, so stock moves by the change made and
 * orders that came in meanwhile are kept.
 */
export function parseQuickEdit(rows: { variantId: unknown; price?: unknown; stock: unknown; stockWas: unknown }[], fixedPrice: boolean): { ok: true; rows: QuickRow[] } | { ok: false; errors: QuickErrors } {
  const errors: QuickErrors = {};
  const out: QuickRow[] = [];
  if (rows.length === 0 || rows.length > 30) return { ok: false, errors: { form: "Nothing to save." } };
  for (const r of rows) {
    if (typeof r.variantId !== "string" || !ID.test(r.variantId)) return { ok: false, errors: { form: "This piece changed. Reload the page." } };
    const id = r.variantId;
    let priceMinor: number | null = null;
    if (fixedPrice) {
      priceMinor = parseRupees(typeof r.price === "string" ? r.price : "");
      if (priceMinor === null || !Number.isFinite(priceMinor) || priceMinor <= 0) errors[`${id}.price`] = "Enter the price in rupees, like 1850.";
      else if (priceMinor > MAX_PRICE_MINOR) errors[`${id}.price`] = "That price is too high.";
    }
    const stockText = typeof r.stock === "string" ? r.stock.trim() : "";
    const stock = /^\d{1,4}$/.test(stockText) ? Number(stockText) : Number.NaN;
    if (!(stock >= 0 && stock <= MAX_STOCK)) errors[`${id}.stock`] = `Enter a whole number from 0 to ${MAX_STOCK}.`;
    const stockWas = typeof r.stockWas === "string" && /^\d{1,4}$/.test(r.stockWas) ? Number(r.stockWas) : Number.NaN;
    if (!Number.isFinite(stockWas)) return { ok: false, errors: { form: "This piece changed. Reload the page." } };
    out.push({ variantId: id, priceMinor, stock, stockWas });
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, rows: out };
}

export type BulkOutcome = { changed: string[]; skipped: { name: string; reason: string }[] };

/** "3 pieces put live. Not changed: Mira Drops (add a photo first)." */
export function bulkSummary(action: BulkAction, outcome: BulkOutcome) {
  const n = outcome.changed.length;
  const pieces = `${n} ${n === 1 ? "piece" : "pieces"}`;
  const done: Record<BulkAction, string> = {
    publish: `${pieces} put live.`,
    hide: `${pieces} hidden (now drafts).`,
    archive: `${pieces} archived.`,
    restore: `${pieces} restored as drafts.`,
    markdown: `${pieces} marked down.`,
    endMarkdown: `${pieces} back to their old price.`,
    addToCollection: `${pieces} added to the collection.`,
  };
  const head = n === 0 ? "Nothing changed." : done[action];
  if (outcome.skipped.length === 0) return head;
  const shown = outcome.skipped.slice(0, 5).map((s) => `${s.name} (${s.reason})`);
  const more = outcome.skipped.length > 5 ? `, and ${outcome.skipped.length - 5} more` : "";
  return `${head} Not changed: ${shown.join("; ")}${more}.`;
}
