import { describe, expect, it } from "vitest";
import type { CatalogProduct } from "./catalog-types";
import { rupees } from "./money";
import { upsellFrom } from "./upsell";

type P = Pick<CatalogProduct, "id" | "line" | "category" | "stock" | "facets" | "priceMinor" | "variants">;
const piece = (id: string, price: number, extra: Partial<P> = {}): P => ({
  id,
  line: "fashion",
  category: "earrings",
  stock: 3,
  priceMinor: rupees(price),
  variants: [{ id: `${id}-v`, sku: id, label: null, stock: 3 }],
  facets: { metal: "Brass", plating: "18k gold", stone: null, nickelFree: true, colours: [] },
  ...extra,
});

describe("upsellFrom", () => {
  const inBag = [piece("bag", 1850, { category: "necklaces" })];

  it("offers only one-tap extras: one size, in stock, not in the bag, not too dear", () => {
    const pool = [
      inBag[0],
      piece("ring-sizes", 900, { variants: [{ id: "a", sku: "a", label: "6", stock: 2 }, { id: "b", sku: "b", label: "7", stock: 2 }] }),
      piece("sold", 900, { stock: 0, variants: [{ id: "s", sku: "s", label: null, stock: 0 }] }),
      piece("dear", 9000),
      piece("ok", 1200),
    ];
    expect(upsellFrom(inBag, pool, 0).map((p) => p.id)).toEqual(["ok"]);
  });

  it("puts pieces that make delivery free first, then the best match, then the cheapest", () => {
    const pool = [
      piece("cheap-match", 800),
      piece("cheap-plain", 700, { facets: { metal: "Alloy", plating: null, stone: null, nickelFree: false, colours: [] } }),
      piece("closes-gap", 3200),
      piece("too-small", 3000),
    ];
    // Rs 3,150 to free delivery: only closes-gap gets there.
    expect(upsellFrom(inBag, pool, rupees(3150)).map((p) => p.id)).toEqual(["closes-gap", "cheap-match", "too-small", "cheap-plain"]);
    // Delivery already free: best match first, then price.
    expect(upsellFrom(inBag, pool, 0).map((p) => p.id)).toEqual(["cheap-match", "too-small", "closes-gap", "cheap-plain"]);
  });

  it("lets a piece that makes delivery free cost more than an ordinary extra, but only near the gap", () => {
    expect(upsellFrom(inBag, [piece("big-gap", 5000)], rupees(4500)).map((p) => p.id)).toEqual(["big-gap"]);
    expect(upsellFrom(inBag, [piece("big-gap", 5000)], 0)).toEqual([]);
    expect(upsellFrom(inBag, [piece("far-over", 5950)], rupees(3150))).toEqual([]);
  });

  it("offers nothing for an empty bag", () => {
    expect(upsellFrom([], [piece("ok", 900)], 0)).toEqual([]);
  });
});
