import type { CatalogProduct } from "./catalog-types";
import { LOOK_RULES } from "./complete-look";

/**
 * "Frequently bought together": pieces that shoppers ordered in the same order as this one. Pure, so
 * the rule is tested on its own; the counts come from orders (`boughtTogetherPairs` in catalog.ts).
 *
 * A pair counts once per order, whatever the quantities. Only orders that were not cancelled, from
 * the last `withinDays`, count, so a piece that stopped selling with another drops out. A piece is
 * suggested from `minOrders` shared orders (one order is chance, not a pattern), only while it is
 * live and in stock, most shared orders first; ties keep the catalog's own order.
 */
export const BOUGHT_TOGETHER_RULES = {
  minOrders: 2,
  withinDays: 365,
  /** The row shows from this many pieces. */
  min: 1,
  max: 4,
} as const;

/** How many orders held both pieces (`a` < `b`, so each pair is listed once). */
export type PairCount = { a: string; b: string; orders: number };

type Piece = Pick<CatalogProduct, "id" | "stock">;

export function boughtTogetherFrom<T extends Piece>(pieceId: string, pairs: readonly PairCount[], pool: readonly T[], count: number = BOUGHT_TOGETHER_RULES.max): T[] {
  const rules = BOUGHT_TOGETHER_RULES;
  const shared = new Map<string, number>();
  for (const { a, b, orders } of pairs) {
    if (orders < rules.minOrders || a === b) continue;
    const other = a === pieceId ? b : b === pieceId ? a : null;
    if (other) shared.set(other, (shared.get(other) ?? 0) + orders);
  }
  if (shared.size === 0) return [];
  const picks = pool
    .map((item, index) => ({ item, index, orders: shared.get(item.id) ?? 0 }))
    .filter((p) => p.orders > 0 && p.item.id !== pieceId && p.item.stock > 0)
    .sort((x, y) => y.orders - x.orders || x.index - y.index)
    .slice(0, count)
    .map((p) => p.item);
  return picks.length >= rules.min ? picks : [];
}

/**
 * The product page's three rows without a piece twice: "Complete the look" drops what is already
 * bought together (and hides below its own minimum), "You may also like" drops both.
 */
export function withoutRepeats<T extends Pick<CatalogProduct, "id">>(together: T[], look: T[], related: T[], relatedCount = 4) {
  const shown = new Set(together.map((p) => p.id));
  const kept = look.filter((p) => !shown.has(p.id));
  const finalLook = kept.length >= LOOK_RULES.min ? kept : [];
  for (const p of finalLook) shown.add(p.id);
  return { look: finalLook, related: related.filter((p) => !shown.has(p.id)).slice(0, relatedCount) };
}
