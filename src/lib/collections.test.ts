import { describe, expect, it } from "vitest";
import { describeRule, isCollectionSlug, isSystemCollection, matchesRule, moved, mustBeHandPicked, parseRule, systemUse } from "./collections";
import { rupees } from "./money";

const piece = (over: Partial<{ line: "silver" | "fashion"; category: string; priceMinor: number; stock: number }> = {}) => ({
  line: "silver" as const,
  category: "rings",
  priceMinor: rupees(4000),
  stock: 3,
  ...over,
});

describe("collection rules", () => {
  it("match on line, category, price band and stock together", () => {
    const rule = parseRule({ line: "SILVER", categorySlug: "rings", minPriceMinor: rupees(2000), maxPriceMinor: rupees(5000), inStockOnly: true })!;
    expect(matchesRule(rule, piece())).toBe(true);
    expect(matchesRule(rule, piece({ line: "fashion" }))).toBe(false);
    expect(matchesRule(rule, piece({ category: "earrings" }))).toBe(false);
    expect(matchesRule(rule, piece({ stock: 0 }))).toBe(false);
  });

  it("include the lowest price and stop just under the highest", () => {
    const rule = parseRule({ minPriceMinor: rupees(2000), maxPriceMinor: rupees(5000) })!;
    expect(matchesRule(rule, piece({ priceMinor: rupees(2000) }))).toBe(true);
    expect(matchesRule(rule, piece({ priceMinor: rupees(2000) - 1 }))).toBe(false);
    expect(matchesRule(rule, piece({ priceMinor: rupees(5000) - 1 }))).toBe(true);
    expect(matchesRule(rule, piece({ priceMinor: rupees(5000) }))).toBe(false);
  });

  it("refuse anything that is not a well-formed rule, without throwing", () => {
    for (const bad of [
      null,
      undefined,
      "SILVER",
      [],
      {},
      { line: "GOLD" },
      { line: "SILVER", extra: 1 },
      { categorySlug: "../rings" },
      { maxPriceMinor: 1.5 },
      { maxPriceMinor: -100 },
      { minPriceMinor: 500, maxPriceMinor: 500 },
      { minPriceMinor: 900, maxPriceMinor: 500 },
      JSON.parse('{"__proto__": {"line": "SILVER"}}'),
      { inStockOnly: false },
    ]) {
      expect(parseRule(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it("read back as plain words for the dashboard", () => {
    expect(describeRule(parseRule({ line: "SILVER", categorySlug: "rings", maxPriceMinor: rupees(5000) })!, () => "Rings")).toBe("Silver · Rings · Under Rs 5,000");
    expect(describeRule(parseRule({ minPriceMinor: rupees(10000), inStockOnly: true })!)).toBe("Rs 10,000 and above · In stock");
    expect(describeRule(parseRule({ minPriceMinor: rupees(2000), maxPriceMinor: rupees(5000) })!)).toBe("Rs 2,000 to under Rs 5,000");
  });
});

describe("collections", () => {
  it("have URL-safe addresses only", () => {
    for (const ok of ["eid", "bridal-silver", "under-rs-2000"]) expect(isCollectionSlug(ok)).toBe(true);
    for (const bad of ["", "Eid", "eid-", "-eid", "a--b", "eid/x", "../eid", "a".repeat(61), "eid edit"]) expect(isCollectionSlug(bad), bad).toBe(false);
  });

  it("protect the ones the shop's own pages are built on", () => {
    for (const s of ["new-in", "bestsellers", "eid", "for-mum"]) expect(isSystemCollection(s)).toBe(true);
    expect(isSystemCollection("bridal-silver")).toBe(false);
    expect(isSystemCollection("under-rs-3000")).toBe(false); // a price edit is worked out, not a collection
    expect(systemUse("wedding")).toContain("/gifts/wedding");
    expect(mustBeHandPicked("bestsellers")).toBe(true);
    expect(mustBeHandPicked("eid")).toBe(false);
  });

  it("move one step at a time and stay put at the ends", () => {
    expect(moved(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moved(["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
    const ids = ["a", "b"];
    expect(moved(ids, "a", -1)).toBe(ids);
    expect(moved(ids, "b", 1)).toBe(ids);
    expect(moved(ids, "z", 1)).toBe(ids);
  });
});
