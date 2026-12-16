import { describe, expect, it } from "vitest";
import { menuColumns, priceBandOf } from "./menu";

describe("priceBandOf", () => {
  it("reads a rule that only limits price, line and stock", () => {
    expect(priceBandOf({ line: "FASHION", maxPriceMinor: 200_000, inStockOnly: true })).toBe(200_000);
    expect(priceBandOf({ maxPriceMinor: 500_000 })).toBe(500_000);
  });
  it("leaves real collections alone", () => {
    expect(priceBandOf(null)).toBeNull();
    expect(priceBandOf({ line: "FASHION", categorySlug: "rings", maxPriceMinor: 200_000 })).toBeNull();
    expect(priceBandOf({ minPriceMinor: 100_000, maxPriceMinor: 200_000 })).toBeNull();
    expect(priceBandOf({ line: "SILVER" })).toBeNull();
  });
});

describe("menuColumns", () => {
  it("puts a price collection under Shop by price, in price order", () => {
    const { collections, prices } = menuColumns("/fashion", [
      { name: "Gold Tones", slug: "gold-tones" },
      { name: "Under Rs 2,000", slug: "under-rs-2000", priceMinor: 200_000 },
    ]);
    expect(collections).toEqual([{ label: "Gold Tones", href: "/collections/gold-tones" }]);
    expect(prices).toEqual([
      { label: "Under Rs 2,000", href: "/collections/under-rs-2000" },
      { label: "Under Rs 3,000", href: "/fashion?price=3000" },
      { label: "Under Rs 5,000", href: "/fashion?price=5000" },
      { label: "Under Rs 10,000", href: "/fashion?price=10000" },
      { label: "All prices", href: "/fashion" },
    ]);
  });
  it("a price collection replaces the fixed band of the same amount", () => {
    const { prices } = menuColumns("/silver", [{ name: "Gifts under 5k", slug: "under-5k", priceMinor: 500_000 }]);
    expect(prices.map((p) => p.label)).toEqual(["Under Rs 3,000", "Gifts under 5k", "Under Rs 10,000", "All prices"]);
  });
  it("keeps the fixed bands when there are no price collections", () => {
    expect(menuColumns("/silver", []).prices.map((p) => p.href)).toEqual(["/silver?price=3000", "/silver?price=5000", "/silver?price=10000", "/silver"]);
  });
});
