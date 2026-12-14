import type { CatalogProduct } from "./catalog-types";
import { lookScore } from "./complete-look";
import { rupees } from "./money";

/**
 * "Add to your order" on the bag page. Pure, so the rule is tested on its own. Only pieces a
 * shopper can add in one tap (one size, in stock, not already in the bag) and small enough to be an
 * extra. While delivery is not yet free, pieces that would make it free come first. Then the best
 * match with what is in the bag (src/lib/complete-look.ts), then the cheapest.
 */
export const UPSELL_RULES = {
  count: 4,
  /** An extra, not a second main purchase. */
  maxPriceMinor: rupees(3500),
  /** A piece that makes delivery free may cost up to this much more than the amount still needed. */
  gapSlackMinor: rupees(2000),
} as const;

type Piece = Pick<CatalogProduct, "id" | "line" | "category" | "stock" | "facets" | "priceMinor" | "variants">;

export function upsellFrom<T extends Piece>(inBag: T[], pool: T[], toFreeMinor: number, count: number = UPSELL_RULES.count): T[] {
  if (inBag.length === 0) return [];
  const bagIds = new Set(inBag.map((p) => p.id));
  const closes = (p: T) => toFreeMinor > 0 && p.priceMinor >= toFreeMinor;
  const match = (p: T) => Math.max(...inBag.map((b) => (b.line === p.line ? lookScore(b, p) : 0)));
  return pool
    .filter((p) => !bagIds.has(p.id) && p.variants.length === 1 && p.variants[0].stock > 0 && p.stock > 0)
    .filter((p) => p.priceMinor <= UPSELL_RULES.maxPriceMinor || (closes(p) && p.priceMinor <= toFreeMinor + UPSELL_RULES.gapSlackMinor))
    .map((p, index) => ({ p, index, closes: closes(p), match: match(p) }))
    .sort((a, b) => Number(b.closes) - Number(a.closes) || b.match - a.match || a.p.priceMinor - b.p.priceMinor || a.index - b.index)
    .slice(0, count)
    .map((x) => x.p);
}
