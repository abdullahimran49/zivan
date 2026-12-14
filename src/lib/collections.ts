import { z } from "zod";
import { GIFT_EDITS, isCollectionEdit } from "./gifts";

/**
 * Collections: pure rules shared by the shop and the staff dashboard. A collection is either a
 * hand-picked list (MANUAL) or a saved rule (RULE) such as "Silver, rings, under Rs 5,000" that
 * picks live pieces by itself as the catalog changes.
 */

/** Slug of a collection's public page, /collections/<slug>. */
export const COLLECTION_SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const MAX_SLUG = 60;
/** Most pieces a hand-picked collection holds, and most a page lists. */
export const MAX_PIECES = 200;
/** Featured collections shown in one line's menu. */
export const MENU_LIMIT = 5;

export const isCollectionSlug = (s: string) => s.length <= MAX_SLUG && COLLECTION_SLUG.test(s);

/**
 * Collections the shop's own pages are built on: the home rows and the gift edits. Staff curate
 * what is in them, but cannot rename their address or delete them, or those pages would break.
 */
export const SYSTEM_COLLECTIONS: readonly string[] = ["new-in", "bestsellers", ...GIFT_EDITS.filter(isCollectionEdit).map((e) => e.slug)];
export const isSystemCollection = (slug: string) => SYSTEM_COLLECTIONS.includes(slug);

/** New and Bestseller badges are read from hand-picked links, so these two stay hand-picked. */
export const mustBeHandPicked = (slug: string) => slug === "new-in" || slug === "bestsellers";

/** Where each system collection shows on the shop, for the dashboard. */
export function systemUse(slug: string): string | null {
  if (slug === "new-in") return "New in page and the home page row";
  if (slug === "bestsellers") return "Bestseller badges and the home page row";
  const edit = GIFT_EDITS.find((e) => e.slug === slug);
  return edit ? `Gift edit "${edit.name}" at /gifts/${slug}` : null;
}

export const ruleSchema = z
  .object({
    line: z.enum(["SILVER", "FASHION"]).optional(),
    categorySlug: z.string().regex(COLLECTION_SLUG).max(40).optional(),
    minPriceMinor: z.number().int().min(0).max(1_000_000_000).optional(),
    maxPriceMinor: z.number().int().min(1).max(1_000_000_000).optional(),
    inStockOnly: z.boolean().optional(),
  })
  .strict()
  .refine((r) => r.line || r.categorySlug || r.minPriceMinor != null || r.maxPriceMinor != null || r.inStockOnly, "A rule needs at least one condition.")
  .refine((r) => r.minPriceMinor == null || r.maxPriceMinor == null || r.minPriceMinor < r.maxPriceMinor, "The lowest price must be below the highest.");

export type CollectionRule = z.infer<typeof ruleSchema>;

/** A stored rule, or null when it is missing or not a rule we can trust (never throws). */
export function parseRule(value: unknown): CollectionRule | null {
  const parsed = ruleSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

type Matchable = { line: "silver" | "fashion"; category: string; priceMinor: number; stock: number };

/** Whether a live piece belongs in a rule collection. Prices: from min (inclusive) to under max. */
export function matchesRule(rule: CollectionRule, p: Matchable) {
  if (rule.line && p.line !== (rule.line === "SILVER" ? "silver" : "fashion")) return false;
  if (rule.categorySlug && p.category !== rule.categorySlug) return false;
  if (rule.minPriceMinor != null && p.priceMinor < rule.minPriceMinor) return false;
  if (rule.maxPriceMinor != null && p.priceMinor >= rule.maxPriceMinor) return false;
  if (rule.inStockOnly && p.stock <= 0) return false;
  return true;
}

const rs = (paisa: number) => `Rs ${(paisa / 100).toLocaleString("en-PK", { maximumFractionDigits: 2 })}`;

/** "Silver · Rings · Rs 2,000 to under Rs 5,000 · In stock", for the dashboard. */
export function describeRule(rule: CollectionRule, categoryName?: (slug: string) => string) {
  const parts: string[] = [];
  if (rule.line) parts.push(rule.line === "SILVER" ? "Silver" : "Fashion");
  if (rule.categorySlug) parts.push(categoryName?.(rule.categorySlug) ?? rule.categorySlug);
  const { minPriceMinor: min, maxPriceMinor: max } = rule;
  if (min != null && max != null) parts.push(`${rs(min)} to under ${rs(max)}`);
  else if (min != null) parts.push(`${rs(min)} and above`);
  else if (max != null) parts.push(`Under ${rs(max)}`);
  if (rule.inStockOnly) parts.push("In stock");
  return parts.join(" · ");
}

/** New order of ids after moving one a step up (-1) or down (1); unchanged at the ends. */
export function moved<T>(ids: T[], id: T, direction: -1 | 1) {
  const from = ids.indexOf(id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= ids.length) return ids;
  const next = [...ids];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}
