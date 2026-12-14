import { describe, expect, it } from "vitest";
import { averageRating, categories, materialLine } from "./catalog-types";
import { bestsellerSlugs, categoryDescriptions, materials, newInSlugs, products, ratingsFor } from "./catalog-sample";

describe("demo catalog integrity (seed source)", () => {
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

  it("puts every product in a known category, and every category has an intro", () => {
    const known = new Set(categories.map((c) => c.slug));
    for (const p of products) expect(known.has(p.category), p.slug).toBe(true);
    for (const c of categories) expect(categoryDescriptions[c.slug], c.slug).toBeTruthy();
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

  it("maps every material line to structured fields that read back the same", () => {
    for (const p of products) {
      const m = materials[p.material];
      expect(m, p.slug).toBeDefined();
      expect(materialLine(m), p.slug).toBe(p.material);
    }
  });

  it("lists only real products in the home page collections, four each", () => {
    const slugs = new Set(products.map((p) => p.slug));
    expect(newInSlugs).toHaveLength(4);
    expect(bestsellerSlugs).toHaveLength(4);
    for (const s of [...newInSlugs, ...bestsellerSlugs]) expect(slugs.has(s), s).toBe(true);
  });
});

describe("ratingsFor", () => {
  it("returns whole stars from 1 to 5 whose average matches the target", () => {
    for (const p of products.filter((x) => x.rating && x.reviewCount)) {
      const stars = ratingsFor(p.rating!, p.reviewCount!);
      expect(stars, p.slug).toHaveLength(p.reviewCount!);
      expect(stars.every((s) => Number.isInteger(s) && s >= 1 && s <= 5), p.slug).toBe(true);
      expect(Math.abs(averageRating(stars)! - p.rating!), p.slug).toBeLessThanOrEqual(0.1);
    }
  });
});
