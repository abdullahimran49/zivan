import { describe, expect, it } from "vitest";
import { completeLookFrom, lookScore } from "./complete-look";
import type { CatalogProduct } from "./catalog-types";

type P = Pick<CatalogProduct, "id" | "slug" | "line" | "category" | "stock" | "facets">;
const piece = (id: string, category: string, facets: Partial<P["facets"]> = {}, extra: Partial<P> = {}): P => ({
  id,
  slug: id,
  line: "fashion",
  category,
  stock: 5,
  facets: { metal: "Brass", plating: "18k gold", stone: null, nickelFree: true, colours: [], ...facets },
  ...extra,
});

describe("lookScore", () => {
  it("weighs the plating tone and metal most, then colour, then stone", () => {
    const ring = piece("r", "rings", { stone: "Pearl", colours: ["White"] });
    expect(lookScore(ring, piece("a", "earrings", { stone: "Pearl", colours: ["white"] }))).toBe(10);
    expect(lookScore(ring, piece("b", "earrings", { plating: "Rhodium" }))).toBe(3);
    expect(lookScore(ring, piece("c", "earrings", { metal: "Alloy", plating: null }))).toBe(0);
  });
});

describe("completeLookFrom", () => {
  const ring = piece("ring", "rings");
  it("picks one piece per other category, best match first, in stock only, same line only", () => {
    const pool = [
      ring,
      piece("ring-2", "rings"), // same category: never
      piece("ear-silver", "earrings", { plating: "Rhodium", metal: "Silver" }),
      piece("ear-gold", "earrings"), // better earrings
      piece("neck-gold", "necklaces"),
      piece("brace-sold", "bracelets", {}, { stock: 0 }), // sold out: never
      piece("silver-neck", "necklaces", {}, { line: "silver" }), // other line: never
      piece("anklet-plain", "anklets", { plating: null, metal: "Alloy" }),
    ];
    expect(completeLookFrom(ring, pool).map((p) => p.id)).toEqual(["ear-gold", "neck-gold", "anklet-plain"]);
    expect(completeLookFrom(ring, pool, 2).map((p) => p.id)).toEqual(["ear-gold", "neck-gold"]);
  });

  it("shows nothing rather than a single suggestion", () => {
    expect(completeLookFrom(ring, [ring, piece("only", "earrings")])).toEqual([]);
  });
});
