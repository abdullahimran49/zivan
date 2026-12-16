import type { CatalogProduct } from "./catalog-types";

/**
 * "Complete the look": pieces from the same line, in other categories, that wear well with this
 * one. Pure, so the rule is tested on its own. Each candidate scores on what makes jewellery read
 * as a set: the same plating tone (gold with gold, rhodium with rhodium) and metal count most, a
 * shared colour next, the same stone last. Only pieces in stock, one per category, best first.
 */
export const LOOK_RULES = {
  /** The row shows from this many pieces; one suggestion alone is not a look. */
  min: 2,
  max: 4,
  weights: { plating: 4, metal: 3, colour: 2, stone: 1 },
} as const;

type Piece = Pick<CatalogProduct, "id" | "slug" | "line" | "category" | "stock" | "facets">;

const same = (a: string | null, b: string | null) => a !== null && b !== null && a.toLowerCase() === b.toLowerCase();

export function lookScore(piece: Pick<Piece, "facets">, other: Pick<Piece, "facets">) {
  const w = LOOK_RULES.weights;
  const a = piece.facets;
  const b = other.facets;
  const colours = new Set(a.colours.map((c) => c.toLowerCase()));
  return (
    (same(a.plating, b.plating) ? w.plating : 0) +
    (same(a.metal, b.metal) ? w.metal : 0) +
    (b.colours.some((c) => colours.has(c.toLowerCase())) ? w.colour : 0) +
    (same(a.stone, b.stone) ? w.stone : 0)
  );
}

export function completeLookFrom<T extends Piece>(piece: T, pool: T[], count: number = LOOK_RULES.max): T[] {
  const best = new Map<string, { item: T; score: number; index: number }>();
  pool.forEach((other, index) => {
    if (other.line !== piece.line || other.category === piece.category || other.stock <= 0 || other.id === piece.id) return;
    const score = lookScore(piece, other);
    const current = best.get(other.category);
    // Ties keep the catalog's own order (the pool comes newest first).
    if (!current || score > current.score) best.set(other.category, { item: other, score, index });
  });
  const picks = [...best.values()].sort((x, y) => y.score - x.score || x.index - y.index).slice(0, count).map((b) => b.item);
  return picks.length >= LOOK_RULES.min ? picks : [];
}
