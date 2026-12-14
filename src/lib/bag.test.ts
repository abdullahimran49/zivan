import { describe, expect, it } from "vitest";
import { addToBag, deliveryFor, emptyBag, itemCount, MAX_PER_LINE, parseBag, removeFromBag, setQuantity, type BagLine } from "./bag";

const line = (variantId: string, quantity = 1): BagLine => ({
  variantId,
  quantity,
  snapshot: { productId: "p", name: "Halo Band Ring", href: "/silver/rings/halo-band-ring", line: "silver", shape: "ring", variantLabel: "Size 8", priceMinor: 495000 },
});

describe("bag", () => {
  it("merges repeat adds of the same variant", () => {
    const bag = addToBag(addToBag(emptyBag, line("a"), 10), line("a", 2), 10);
    expect(bag.lines).toHaveLength(1);
    expect(itemCount(bag)).toBe(3);
  });

  it("never holds more than is available, or more than the per-line limit", () => {
    expect(itemCount(addToBag(emptyBag, line("a", 4), 2))).toBe(2);
    expect(itemCount(addToBag(emptyBag, line("a", 50), 99))).toBe(MAX_PER_LINE);
    expect(addToBag(emptyBag, line("a"), 0)).toBe(emptyBag);
  });

  it("removes a line when its quantity is set to zero", () => {
    const bag = addToBag(addToBag(emptyBag, line("a"), 5), line("b"), 5);
    expect(setQuantity(bag, "a", 0).lines.map((l) => l.variantId)).toEqual(["b"]);
    expect(removeFromBag(bag, "b").lines.map((l) => l.variantId)).toEqual(["a"]);
    expect(setQuantity(bag, "a", 3).lines[0].quantity).toBe(3);
  });

  it("reads stored bags defensively", () => {
    expect(parseBag(null)).toEqual(emptyBag);
    expect(parseBag("not json")).toEqual(emptyBag);
    expect(parseBag(JSON.stringify({ lines: [{ variantId: 1 }, line("a", 2), { ...line("b"), quantity: -1 }] })).lines).toHaveLength(1);
    expect(parseBag(JSON.stringify({ lines: [line("a", 40)] })).lines[0].quantity).toBe(MAX_PER_LINE);
  });
});

describe("deliveryFor", () => {
  const settings = { deliveryFeeMinor: 25_000, freeShippingThresholdMinor: 500_000 };
  it("charges the flat fee below the threshold and nothing at or above it", () => {
    expect(deliveryFor(499_900, settings)).toBe(25_000);
    expect(deliveryFor(500_000, settings)).toBe(0);
    expect(deliveryFor(0, settings)).toBe(0);
  });
});

describe("photo keys kept in the bag", () => {
  it("keeps keys we made and drops anything else", () => {
    const line = (photo: unknown) =>
      JSON.stringify({ lines: [{ variantId: "v1", quantity: 1, snapshot: { productId: "p", name: "Ring", href: "/x", line: "silver", shape: "ring", variantLabel: null, priceMinor: 100, photo } }] });
    expect(parseBag(line("products/cm0abc/x7y8z9")).lines[0].snapshot.photo).toBe("products/cm0abc/x7y8z9");
    for (const bad of ["https://evil.example/a.webp", "../../etc/passwd", "products/a/b\"onerror=", 42]) {
      expect(parseBag(line(bad)).lines[0].snapshot.photo).toBeUndefined();
    }
  });
});
