import { describe, expect, it } from "vitest";
import { averageRating, badgeFor, materialLine, productHref, publicName, relatedFrom, shapeFor, visibleRating } from "./catalog-types";

describe("materialLine", () => {
  it("reads plated pieces naturally", () => {
    expect(materialLine({ metal: "Brass", plating: "18k gold", nickelFree: true })).toBe("18k gold-plated brass, nickel-free");
    expect(materialLine({ metal: "Stainless steel", plating: "Gold" })).toBe("Gold-plated stainless steel");
  });
  it("keeps silver and stones as written", () => {
    expect(materialLine({ metal: "925 Sterling Silver", stone: "Zircon" })).toBe("925 Sterling Silver, zircon");
  });
  it("returns an empty string when nothing is filled in", () => {
    expect(materialLine({})).toBe("");
  });
});

describe("badgeFor", () => {
  it("never badges a sold-out piece", () => {
    expect(badgeFor({ isNew: true, isBestseller: true, stock: 0 })).toBeUndefined();
  });
  it("prefers New, then Bestseller, then Low stock", () => {
    expect(badgeFor({ isNew: true, isBestseller: true, stock: 1 })).toBe("New");
    expect(badgeFor({ isNew: false, isBestseller: true, stock: 1 })).toBe("Bestseller");
    expect(badgeFor({ isNew: false, isBestseller: false, stock: 3 })).toBe("Low stock");
    expect(badgeFor({ isNew: false, isBestseller: false, stock: 4 })).toBeUndefined();
  });
});

describe("relatedFrom", () => {
  const p = (slug: string, line: "silver" | "fashion", category: string) => ({ slug, line, category });
  const pool = [p("a", "silver", "rings"), p("b", "silver", "earrings"), p("c", "silver", "rings"), p("d", "fashion", "rings"), p("e", "silver", "sets")];

  it("suggests the same line, same category first, never the product itself", () => {
    const related = relatedFrom(pool[0], pool);
    expect(related.map((r) => r.slug)).toEqual(["c", "b", "e"]);
  });
  it("caps the count", () => {
    expect(relatedFrom(pool[0], pool, 1)).toHaveLength(1);
  });
});

describe("publicName", () => {
  it("shows a first name and last initial, never the full name", () => {
    expect(publicName("Ayesha Khan")).toBe("Ayesha K.");
    expect(publicName("  muhammad  ali  raza ")).toBe("Muhammad R.");
    expect(publicName("hira")).toBe("Hira");
    expect(publicName("")).toBe("A ZIVAN customer");
    expect(publicName(null)).toBe("A ZIVAN customer");
  });
});

describe("visibleRating", () => {
  it("hides stars until a piece has three approved reviews", () => {
    expect(visibleRating(5, 2)).toEqual({ rating: undefined, reviewCount: undefined });
    expect(visibleRating(4.666, 3)).toEqual({ rating: 4.7, reviewCount: 3 });
  });
});

describe("helpers", () => {
  it("builds product links as /line/category/slug", () => {
    expect(productHref({ line: "silver", category: "rings", slug: "halo-band-ring" })).toBe("/silver/rings/halo-band-ring");
  });
  it("averages ratings to one decimal, or nothing without reviews", () => {
    expect(averageRating([5, 4, 4])).toBe(4.3);
    expect(averageRating([])).toBeUndefined();
  });
  it("falls back to a ring for unknown categories", () => {
    expect(shapeFor("necklaces")).toBe("necklace");
    expect(shapeFor("brooches")).toBe("ring");
  });
});
