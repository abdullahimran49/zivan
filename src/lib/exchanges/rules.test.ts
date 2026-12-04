import { describe, expect, it } from "vitest";
import { checkRefund, creditFor, exchangeWindow, isExchangeQueue, parseRequest, requestable, rupeesToPaisa, settlement, shopAtFault } from "./rules";

const day = 86_400_000;

describe("exchange rules", () => {
  it("opens the window at delivery and closes it 7 days later", () => {
    const delivered = new Date("2026-12-01T10:00:00Z");
    expect(exchangeWindow(delivered, new Date("2026-12-01T10:00:00Z")).open).toBe(true);
    expect(exchangeWindow(delivered, new Date(delivered.getTime() + 7 * day - 1)).open).toBe(true);
    expect(exchangeWindow(delivered, new Date(delivered.getTime() + 7 * day))).toMatchObject({ open: false, closesAt: new Date("2026-12-08T10:00:00Z") });
    expect(exchangeWindow(delivered, new Date("2026-11-30T10:00:00Z")).open).toBe(false); // clock skew: not before delivery
    expect(exchangeWindow(null).open).toBe(false);
  });

  it("credits what was paid, sharing an order discount and never rounding up", () => {
    expect(creditFor([{ unitPriceMinor: 185_000, quantity: 2 }], { subtotalMinor: 500_000, discountMinor: 0 })).toBe(370_000);
    // 10% off the order: the returned pieces carry 10% off too.
    expect(creditFor([{ unitPriceMinor: 100_000, quantity: 1 }], { subtotalMinor: 300_000, discountMinor: 30_000 })).toBe(90_000);
    expect(creditFor([{ unitPriceMinor: 33_333, quantity: 1 }], { subtotalMinor: 100_000, discountMinor: 1 })).toBe(33_332);
    // Large values stay exact.
    expect(creditFor([{ unitPriceMinor: 2_000_000_000, quantity: 5 }], { subtotalMinor: 2_000_000_000, discountMinor: 0 })).toBe(10_000_000_000);
    expect(creditFor([{ unitPriceMinor: 100, quantity: 1 }], { subtotalMinor: 0, discountMinor: 0 })).toBe(0);
  });

  it("counts what can still be asked for, ignoring declined requests", () => {
    const left = requestable([{ id: "a", quantity: 3 }, { id: "b", quantity: 1 }], [{ orderItemId: "a", quantity: 2 }, { orderItemId: "b", quantity: 1 }]);
    expect(Object.fromEntries(left)).toEqual({ a: 1, b: 0 });
  });

  it("validates a customer's request", () => {
    const available = new Map([["a", 2], ["b", 0]]);
    const base = { reasonCode: "WRONG_SIZE", reason: "", isRefund: false, wanted: "Size 8" };
    expect(parseRequest({ ...base, quantities: { a: 1 } }, available)).toEqual({
      ok: true,
      value: { items: [{ orderItemId: "a", quantity: 1 }], reasonCode: "WRONG_SIZE", reason: "It does not fit", isRefund: false, wanted: "Size 8" },
    });
    const errors = (q: Record<string, number>, extra = {}) => {
      const r = parseRequest({ ...base, quantities: q, ...extra }, available);
      return r.ok ? null : r.errors;
    };
    expect(errors({})).toMatchObject({ items: "Choose at least one piece." });
    expect(errors({ a: 0 })).toMatchObject({ items: "Choose at least one piece." });
    expect(errors({ a: 3 })).toMatchObject({ items: "You can choose at most 2 of a piece." });
    expect(errors({ b: 1 })).toMatchObject({ items: "A piece you chose is already in an exchange." });
    expect(errors({ "other-order-line": 1 })).toMatchObject({ items: "Choose pieces from this order." });
    expect(errors({ a: -1 })).toMatchObject({ items: expect.any(String) });
    expect(errors({ a: 1.5 })).toMatchObject({ items: expect.any(String) });
    expect(errors({ a: 1 }, { reasonCode: "DROP TABLE" })).toMatchObject({ reasonCode: "Choose a reason." });
    expect(errors({ a: 1 }, { reasonCode: "FAULTY", reason: "bad" })).toMatchObject({ reason: expect.any(String) });
    expect(errors({ a: 1 }, { wanted: "" })).toMatchObject({ wanted: expect.any(String) });
    // A refund needs no replacement, and drops any text sent for one.
    const refund = parseRequest({ ...base, quantities: { a: 1 }, isRefund: "refund", wanted: "ignored" }, available);
    expect(refund).toMatchObject({ ok: true, value: { isRefund: true, wanted: null } });
    // Control characters are stripped and long text is cut.
    const long = parseRequest({ ...base, quantities: { a: 1 }, reasonCode: "OTHER", reason: `\u0000Clasp\u0007 broke ${"x".repeat(600)}` }, available);
    expect(long.ok && long.value.reason.startsWith("Clasp broke")).toBe(true);
    expect(long.ok && long.value.reason.length).toBe(500);
  });

  it("settles who owes whom (client defaults O8 and O9)", () => {
    expect(shopAtFault("FAULTY")).toBe(true);
    expect(shopAtFault("WRONG_SIZE")).toBe(false);
    expect(settlement({ isRefund: true, creditMinor: 185_000, feeMinor: 25_000 })).toEqual({ customerPays: 0, refund: 160_000 });
    expect(settlement({ isRefund: true, creditMinor: 10_000, feeMinor: 25_000 })).toEqual({ customerPays: 0, refund: 0 });
    expect(settlement({ isRefund: false, creditMinor: 185_000, feeMinor: 0, replacementMinor: 185_000 })).toEqual({ customerPays: 0, refund: 0 });
    expect(settlement({ isRefund: false, creditMinor: 185_000, feeMinor: 25_000, replacementMinor: 200_000 })).toEqual({ customerPays: 40_000, refund: 0 });
    expect(settlement({ isRefund: false, creditMinor: 185_000, feeMinor: 0, replacementMinor: 150_000 })).toEqual({ customerPays: 0, refund: 35_000 });
  });

  it("checks a logged refund and reads rupee amounts strictly", () => {
    expect(checkRefund({ amountMinor: 160_000, method: "JAZZCASH", reference: "TX-88231" }, 185_000)).toBeNull();
    expect(checkRefund({ amountMinor: 190_000, method: "BANK", reference: "REF123" }, 185_000)).toMatch(/more than/);
    expect(checkRefund({ amountMinor: 0, method: "BANK", reference: "REF123" }, 185_000)).toMatch(/amount/);
    expect(checkRefund({ amountMinor: 100, method: "CASH", reference: "REF123" }, 185_000)).toMatch(/how the money/);
    expect(checkRefund({ amountMinor: 100, method: "BANK", reference: " " }, 185_000)).toMatch(/reference/);
    expect(rupeesToPaisa("1,850")).toBe(185_000);
    expect(rupeesToPaisa("Rs 1850.5")).toBe(185_050);
    expect(rupeesToPaisa("12.345")).toBeNull();
    expect(rupeesToPaisa("-5")).toBeNull();
    expect(rupeesToPaisa("1e5")).toBeNull();
    expect(rupeesToPaisa(5)).toBeNull();
    expect(isExchangeQueue("requested")).toBe(true);
    expect(isExchangeQueue("constructor")).toBe(false);
  });
});
