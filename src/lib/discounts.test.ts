import { describe, expect, it } from "vitest";
import {
  setSaving,
  bestDiscount,
  discountedTotals,
  discountInputSchema,
  isCode,
  normaliseCode,
  offerText,
  percentText,
  priceDiscount,
  statusOf,
  unavailableReason,
  type DiscountInput,
  type ShopperDiscount,
} from "./discounts";

const lines = [
  { variantId: "a", priceMinor: 2_000_00, quantity: 1 },
  { variantId: "b", priceMinor: 1_500_00, quantity: 2 },
];
const all = ["a", "b"];
const d = (over: Partial<ShopperDiscount>): ShopperDiscount => ({
  id: over.id ?? "d1",
  name: "Sale",
  code: null,
  kind: "PERCENT",
  value: 10_00,
  minSubtotalMinor: null,
  minQuantity: null,
  maxDiscountMinor: null,
  covers: all,
  ...over,
});

describe("codes", () => {
  it("are upper case without spaces", () => {
    expect(normaliseCode("  eid 25 ")).toBe("EID25");
    expect(isCode("EID25")).toBe(true);
    expect(isCode("E")).toBe(false);
    expect(isCode("EID-")).toBe(false);
    expect(isCode("-EID")).toBe(false);
    expect(isCode("EID_25")).toBe(false);
    expect(isCode("A".repeat(21))).toBe(false);
    expect(isCode("ÉID25")).toBe(false);
  });
});

describe("priceDiscount", () => {
  it("takes a share off covered pieces, rounding down", () => {
    expect(priceDiscount(d({ value: 12_50 }), lines, 250_00)).toEqual({ ok: true, itemsMinor: 625_00, shippingOffMinor: 0 });
    expect(priceDiscount(d({ value: 3_33 }), [{ variantId: "a", priceMinor: 1_01, quantity: 1 }], 0)).toEqual({ ok: true, itemsMinor: 3, shippingOffMinor: 0 });
  });

  it("only counts the pieces it covers", () => {
    expect(priceDiscount(d({ covers: ["a"] }), lines, 0)).toEqual({ ok: true, itemsMinor: 200_00, shippingOffMinor: 0 });
    const none = priceDiscount(d({ covers: [] }), lines, 0);
    expect(none.ok).toBe(false);
  });

  it("never takes more than the pieces cost", () => {
    expect(priceDiscount(d({ kind: "FIXED_AMOUNT", value: 9_999_00, covers: ["a"] }), lines, 0)).toEqual({ ok: true, itemsMinor: 2_000_00, shippingOffMinor: 0 });
  });

  it("checks the smallest order on the whole bag before discounts", () => {
    const r = priceDiscount(d({ minSubtotalMinor: 6_000_00, code: "BIG" }), lines, 0);
    expect(r).toEqual({ ok: false, reason: "Spend Rs 6,000 or more to use this code. Add Rs 1,000 more." });
    expect(priceDiscount(d({ minSubtotalMinor: 5_000_00 }), lines, 0).ok).toBe(true);
  });

  it("prices any N pieces at the set price once enough covered pieces are in the bag", () => {
    const set = d({ kind: "BUNDLE", value: 4_000_00, minQuantity: 3 }); // Rs 2,000 + 1,500 + 1,500 for Rs 4,000
    expect(priceDiscount(set, lines, 0)).toEqual({ ok: true, itemsMinor: 1_000_00, shippingOffMinor: 0 });
    const short = priceDiscount({ ...set, covers: ["b"] }, lines, 0);
    expect(short).toEqual({ ok: false, reason: "Add 1 more piece from this offer to get any 3 for Rs 4,000." });
    expect(priceDiscount(d({ kind: "BUNDLE", value: 6_000_00, minQuantity: 3 }), lines, 0)).toMatchObject({ ok: false, reason: expect.stringContaining("already cost less") });
  });

  it("makes whole sets from the dearest pieces; the rest pay their own price", () => {
    const bag = [{ variantId: "x", priceMinor: 1_000_00, quantity: 3 }, { variantId: "y", priceMinor: 3_000_00, quantity: 2 }];
    // Sets of 2 for Rs 3,000: (3,000 + 3,000) saves 3,000; (1,000 + 1,000) saves nothing; one Rs 1,000 left over.
    expect(setSaving(bag, 2, 3_000_00)).toBe(3_000_00);
    expect(setSaving(bag, 5, 5_000_00)).toBe(4_000_00); // all five: 9,000 for 5,000
    expect(setSaving(bag, 6, 1_00)).toBe(0); // not enough for one set
  });

  it("waives the delivery fee", () => {
    expect(priceDiscount(d({ kind: "FREE_SHIPPING", value: 0, covers: [] }), lines, 250_00)).toEqual({ ok: true, itemsMinor: 0, shippingOffMinor: 250_00 });
  });

  it("refuses an empty bag", () => {
    expect(priceDiscount(d({}), [], 250_00).ok).toBe(false);
  });
});

describe("bestDiscount", () => {
  it("picks the biggest saving", () => {
    const r = bestDiscount([d({ id: "small", value: 5_00 }), d({ id: "big", value: 15_00 })], lines, 250_00);
    expect(r.applied?.discount.id).toBe("big");
  });

  it("prefers the typed code on a tie and says when a sale beats it", () => {
    const sale = d({ id: "sale", value: 10_00 });
    const code = d({ id: "code", code: "TEN", value: 10_00 });
    expect(bestDiscount([sale, code], lines, 0).applied?.discount.id).toBe("code");
    const weak = d({ id: "weak", code: "FIVE", value: 5_00 });
    const r = bestDiscount([sale, weak], lines, 0);
    expect(r.applied?.discount.id).toBe("sale");
    expect(r.codeOutdone).toBe(true);
  });

  it("explains why a typed code does not apply", () => {
    const r = bestDiscount([d({ code: "SILVER", covers: [] })], lines, 0);
    expect(r.applied).toBeNull();
    expect(r.codeProblem).toBe("This code is not for the pieces in your bag.");
  });

  it("applies nothing when the saving is zero (free delivery on a free-delivery order)", () => {
    expect(bestDiscount([d({ kind: "FREE_SHIPPING", value: 0, code: "SHIP" })], lines, 0).applied).toBeNull();
  });
});

describe("discountedTotals", () => {
  it("adds up: subtotal less discount plus delivery", () => {
    const t = discountedTotals(lines, 250_00, [d({ value: 10_00 })]);
    expect(t).toMatchObject({ subtotalMinor: 5_000_00, discountMinor: 500_00, shippingMinor: 250_00, totalMinor: 4_750_00 });
  });

  it("puts free delivery in the delivery line, not the discount", () => {
    const t = discountedTotals(lines, 250_00, [d({ kind: "FREE_SHIPPING", value: 0 })]);
    expect(t).toMatchObject({ discountMinor: 0, shippingMinor: 0, totalMinor: 5_000_00 });
  });

  it("with no discounts is the plain total", () => {
    expect(discountedTotals(lines, 250_00, [])).toMatchObject({ discountMinor: 0, totalMinor: 5_250_00, applied: null });
  });
});

describe("availability", () => {
  const base = { isActive: true, archivedAt: null, startsAt: null, endsAt: null, usageLimit: null, firstOrderOnly: false, oncePerCustomer: false };
  const now = new Date("2026-12-08T10:00:00Z");

  it("allows a plain active code", () => {
    expect(unavailableReason(base, now, 0)).toBeNull();
  });

  it("refuses paused, archived, early, ended and used-up codes", () => {
    expect(unavailableReason({ ...base, isActive: false }, now, 0)).toMatch(/no longer active/);
    expect(unavailableReason({ ...base, archivedAt: now }, now, 0)).toMatch(/no longer active/);
    expect(unavailableReason({ ...base, startsAt: new Date("2026-12-09T04:00:00Z") }, now, 0)).toMatch(/starts on 9 December 2026 at 09:00/);
    expect(unavailableReason({ ...base, endsAt: now }, now, 0)).toBe("This code has ended.");
    expect(unavailableReason({ ...base, usageLimit: 3 }, now, 3)).toBe("This code has been used up.");
    expect(unavailableReason({ ...base, usageLimit: 3 }, now, 2)).toBeNull();
  });

  it("checks the customer once their number is known", () => {
    const first = { ...base, firstOrderOnly: true };
    expect(unavailableReason(first, now, 0)).toBeNull();
    expect(unavailableReason(first, now, 0, { hasOrdered: true, usedThis: false })).toBe("This code is for a first order only.");
    const once = { ...base, oncePerCustomer: true };
    expect(unavailableReason(once, now, 0, { hasOrdered: true, usedThis: true })).toMatch(/already been used/);
  });

  it("names a status for the dashboard", () => {
    expect(statusOf(base, now, 0)).toBe("Active");
    expect(statusOf({ ...base, archivedAt: now }, now, 0)).toBe("Archived");
    expect(statusOf({ ...base, isActive: false }, now, 0)).toBe("Paused");
    expect(statusOf({ ...base, usageLimit: 1 }, now, 1)).toBe("Used up");
    expect(statusOf({ ...base, startsAt: new Date("2027-01-01") }, now, 0)).toBe("Scheduled");
    expect(statusOf({ ...base, endsAt: new Date("2026-01-01") }, now, 0)).toBe("Ended");
  });
});

describe("words", () => {
  it("describes offers", () => {
    expect(percentText(12_50)).toBe("12.5%");
    expect(offerText({ kind: "PERCENT", value: 15_00, minQuantity: null })).toBe("15% off");
    expect(offerText({ kind: "FIXED_AMOUNT", value: 500_00, minQuantity: null })).toBe("Rs 500 off");
    expect(offerText({ kind: "BUNDLE", value: 5_000_00, minQuantity: 3 })).toBe("Any 3 for Rs 5,000");
    expect(offerText({ kind: "BUNDLE", value: 0, minQuantity: 3 })).toBe("Any 3, price needed");
    expect(offerText({ kind: "FREE_SHIPPING", value: 0, minQuantity: null })).toBe("Free delivery");
    expect(offerText({ kind: "PERCENT", value: 20_00, minQuantity: null, maxDiscountMinor: 5_000_00 })).toBe("20% off, up to Rs 5,000");
  });
});

describe("a cap on a percentage", () => {
  const big = [{ variantId: "a", priceMinor: 40_000_00, quantity: 1 }];
  it("takes off the percentage until it reaches the cap", () => {
    expect(priceDiscount(d({ value: 20_00, maxDiscountMinor: 5_000_00, covers: ["a"] }), big, 0)).toEqual({ ok: true, itemsMinor: 5_000_00, shippingOffMinor: 0 });
    // Under the cap the percentage is taken as it is.
    expect(priceDiscount(d({ value: 10_00, maxDiscountMinor: 5_000_00, covers: ["a"] }), big, 0)).toEqual({ ok: true, itemsMinor: 4_000_00, shippingOffMinor: 0 });
  });
  it("a capped code can lose to a bigger automatic sale", () => {
    const sale = d({ id: "sale", value: 15_00, covers: ["a"] });
    const code = d({ id: "code", code: "BIG20", value: 20_00, maxDiscountMinor: 5_000_00, covers: ["a"] });
    const { applied, codeOutdone } = bestDiscount([sale, code], big, 0);
    expect(applied?.discount.id).toBe("sale");
    expect(applied?.itemsMinor).toBe(6_000_00);
    expect(codeOutdone).toBe(true);
  });
});

describe("discountInputSchema", () => {
  const ok: DiscountInput = {
    name: "Eid sale",
    code: "EID25",
    kind: "PERCENT",
    value: 25_00,
    line: null,
    collectionId: null,
    minSubtotalMinor: null,
    maxDiscountMinor: null,
    minQuantity: null,
    firstOrderOnly: false,
    oncePerCustomer: false,
    startsAt: null,
    endsAt: null,
    usageLimit: null,
    isActive: true,
  };
  const problems = (over: Partial<DiscountInput>) => {
    const r = discountInputSchema.safeParse({ ...ok, ...over });
    return r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [i.path[0], i.message]));
  };

  it("accepts a good discount", () => {
    expect(discountInputSchema.safeParse(ok).success).toBe(true);
  });

  it("keeps values in range for each kind", () => {
    expect(problems({ value: 95_00 }).value).toMatch(/90%/);
    expect(problems({ value: 0 }).value).toBeDefined();
    expect(problems({ kind: "FIXED_AMOUNT", value: 50 }).value).toBeDefined();
    expect(problems({ kind: "FREE_SHIPPING", value: 10 }).value).toBeDefined();
  });

  it("lets only percentages have a cap, from Rs 1", () => {
    expect(problems({ maxDiscountMinor: 5_000_00 })).toEqual({});
    // A set price fixes what the set costs: there is nothing to cap.
    expect(problems({ kind: "BUNDLE", minQuantity: 3, maxDiscountMinor: 5_000_00 }).maxDiscountMinor).toBeDefined();
    expect(problems({ maxDiscountMinor: 50 }).maxDiscountMinor).toBeDefined();
    expect(problems({ kind: "FIXED_AMOUNT", value: 500_00, maxDiscountMinor: 5_000_00 }).maxDiscountMinor).toBeDefined();
    expect(problems({ kind: "FREE_SHIPPING", value: 0, maxDiscountMinor: 5_000_00 }).maxDiscountMinor).toBeDefined();
  });

  it("needs a set size for set prices only", () => {
    expect(problems({ kind: "BUNDLE" }).minQuantity).toBeDefined();
    expect(problems({ kind: "BUNDLE", minQuantity: 3 })).toEqual({});
    // An old percentage set, cleared by migration, cannot be saved until its price is typed.
    expect(problems({ kind: "BUNDLE", minQuantity: 3, value: 0 }).value).toBeDefined();
    expect(problems({ minQuantity: 3 }).minQuantity).toBeDefined();
  });

  it("covers a line or a collection, and free delivery covers everything", () => {
    expect(problems({ line: "SILVER", collectionId: "abc123def456" }).collectionId).toBeDefined();
    expect(problems({ kind: "FREE_SHIPPING", value: 0, line: "SILVER" }).collectionId).toBeDefined();
  });

  it("ends after it starts", () => {
    const at = new Date("2026-12-10T00:00:00Z");
    expect(problems({ startsAt: at, endsAt: at }).endsAt).toBeDefined();
  });

  it("keeps per-customer limits to codes", () => {
    expect(problems({ code: null, firstOrderOnly: true }).firstOrderOnly).toBeDefined();
    expect(problems({ code: null, oncePerCustomer: true }).oncePerCustomer).toBeDefined();
    expect(problems({ code: null, usageLimit: 10 }).usageLimit).toBeDefined();
  });

  it("refuses bad codes, hidden characters and unknown fields", () => {
    expect(problems({ code: "eid25" }).code).toBeDefined();
    expect(problems({ name: "Eid​ sale" }).name).toBeDefined();
    expect(discountInputSchema.safeParse({ ...ok, extra: 1 }).success).toBe(false);
  });
});
