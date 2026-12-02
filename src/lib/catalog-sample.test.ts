import { describe, expect, it } from "vitest";
import { bestsellers, categories, findProduct, newIn, productHref, products, relatedTo } from "./catalog-sample";

describe("sample catalog integrity", () => {
  it("has unique slugs", () => {
    const slugs = products.map((p) => p.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("stores money as integer paisa, with any compare-at price above the price", () => {
    for (const p of products) {
      expect(Number.isInteger(p.priceMinor), p.slug).toBe(true);
      if (p.compareAtMinor !== undefined) {
        expect(Number.isInteger(p.compareAtMinor), p.slug).toBe(true);
        expect(p.compareAtMinor, p.slug).toBeGreaterThan(p.priceMinor);
      }
    }
  });

  it("puts every product in a known category", () => {
    const known = new Set(categories.map((c) => c.slug));
    for (const p of products) expect(known.has(p.category), p.slug).toBe(true);
  });

  it("keeps sized stock equal to the sum of its sizes", () => {
    for (const p of products.filter((x) => x.sizes)) {
      const sum = p.sizes!.reduce((total, s) => total + s.stock, 0);
      expect(p.stock, p.slug).toBe(sum);
    }
  });

  it("gives Silver pieces a weight in whole milligrams", () => {
    for (const p of products.filter((x) => x.line === "silver")) {
      expect(Number.isInteger(p.weightMg), p.slug).toBe(true);
    }
  });

  it("does not badge sold-out pieces as low stock", () => {
    for (const p of products.filter((x) => x.badge === "Low stock")) expect(p.stock, p.slug).toBeGreaterThan(0);
  });
});

describe("catalog helpers", () => {
  it("finds a product only under its own line and category", () => {
    expect(findProduct("silver", "rings", "halo-band-ring")?.name).toBe("Halo Band Ring");
    expect(findProduct("fashion", "rings", "halo-band-ring")).toBeUndefined();
    expect(findProduct("silver", "earrings", "halo-band-ring")).toBeUndefined();
  });

  it("builds product links as /line/category/slug", () => {
    expect(productHref({ line: "silver", category: "rings", slug: "halo-band-ring" })).toBe("/silver/rings/halo-band-ring");
  });

  it("suggests related pieces from the same line, same category first, never the product itself", () => {
    const halo = findProduct("silver", "rings", "halo-band-ring")!;
    const related = relatedTo(halo);
    expect(related).toHaveLength(4);
    expect(related.every((p) => p.line === "silver" && p.slug !== halo.slug)).toBe(true);
    expect(related[0].category).toBe("rings");
  });

  it("fills the home page rows with four products each", () => {
    expect(newIn).toHaveLength(4);
    expect(bestsellers).toHaveLength(4);
    expect(bestsellers.every(Boolean)).toBe(true);
  });
});
