import { describe, expect, it } from "vitest";
import { allTags, autoTags, outcomeOf, parseCustomerQuery, parseStaffTags, phoneDigits, successRate, successText, type CustomerFigures } from "./customers";

const base: CustomerFigures = { orders: 0, delivered: 0, refused: 0, cancelled: 0, open: 0, spentMinor: 0, refusalCount: 0, codBlocked: false };
const f = (over: Partial<CustomerFigures>) => ({ ...base, ...over });

describe("outcomeOf", () => {
  it("groups every order status", () => {
    expect(outcomeOf("DELIVERED")).toBe("delivered");
    expect(outcomeOf("CASH_RECEIVED")).toBe("delivered");
    expect(outcomeOf("RETURNED_TO_ORIGIN")).toBe("refused");
    expect(outcomeOf("CANCELLED")).toBe("cancelled");
    for (const s of ["NEW", "CONFIRMED", "PACKED", "BOOKED", "IN_TRANSIT"]) expect(outcomeOf(s)).toBe("open");
  });
});

describe("success rate", () => {
  it("is empty until an order finishes, and ignores cancelled and open orders", () => {
    expect(successRate(f({ cancelled: 3, open: 2 }))).toBeNull();
    expect(successText(f({ open: 1 }))).toBe("No finished orders");
  });
  it("counts delivered out of delivered plus refused", () => {
    expect(successRate(f({ delivered: 3, refused: 1 }))).toBe(0.75);
    expect(successText(f({ delivered: 2, refused: 1 }))).toBe("67% (2 of 3)");
    expect(successText(f({ delivered: 0, refused: 2 }))).toBe("0% (0 of 2)");
  });
});

describe("automatic tags", () => {
  it("a new customer has none", () => {
    expect(autoTags(f({ orders: 1, open: 1 }))).toEqual([]);
  });
  it("Repeat at two delivered orders, not at two placed", () => {
    expect(autoTags(f({ orders: 2, delivered: 1, cancelled: 1 }))).toEqual([]);
    expect(autoTags(f({ orders: 2, delivered: 2 }))).toEqual(["Repeat"]);
  });
  it("VIP by money spent or by delivered orders", () => {
    expect(autoTags(f({ delivered: 1, spentMinor: 50_000_00 }))).toEqual(["VIP"]);
    expect(autoTags(f({ delivered: 1, spentMinor: 49_999_99 }))).toEqual([]);
    expect(autoTags(f({ delivered: 5, spentMinor: 10_000_00 }))).toEqual(["VIP", "Repeat"]);
  });
  it("Risky after a refusal, when cash on delivery is off, or with a low success rate", () => {
    expect(autoTags(f({ refused: 1, refusalCount: 1 }))).toEqual(["Risky"]);
    expect(autoTags(f({ codBlocked: true }))).toEqual(["Risky"]);
    // Refusals forgiven when staff switched cash on delivery back on still count in the success rate.
    expect(autoTags(f({ delivered: 1, refused: 2, refusalCount: 0 }))).toEqual(["Risky"]);
    expect(autoTags(f({ delivered: 3, refused: 1, refusalCount: 0 }))).toEqual(["Repeat"]);
  });
  it("one refused first order is risky by count, not by rate alone", () => {
    expect(autoTags(f({ refused: 1, refusalCount: 0 }))).toEqual([]);
  });
  it("a loyal customer can be VIP and Risky at once", () => {
    expect(autoTags(f({ delivered: 6, refused: 1, refusalCount: 1, spentMinor: 80_000_00 }))).toEqual(["VIP", "Repeat", "Risky"]);
  });
  it("staff tags follow, without repeats", () => {
    expect(allTags(f({ delivered: 2 }), ["Wholesale", "wholesale", "repeat", "Lahore"])).toEqual(["Repeat", "Wholesale", "Lahore"]);
  });
});

describe("parseStaffTags", () => {
  it("splits, trims, keeps the first spelling and drops empties", () => {
    expect(parseStaffTags(" Wholesale ,  bridal   client,,WHOLESALE ")).toEqual({ tags: ["Wholesale", "bridal client"] });
    expect(parseStaffTags("")).toEqual({ tags: [] });
  });
  it("accepts Urdu letters", () => {
    expect(parseStaffTags("خاص گاہک")).toEqual({ tags: ["خاص گاہک"] });
  });
  it("refuses the shop's own tags", () => {
    expect(parseStaffTags("vip")).toHaveProperty("error");
    expect(parseStaffTags("Risky")).toHaveProperty("error");
  });
  it("refuses markup, formulas and long or too many tags", () => {
    expect(parseStaffTags("<b>x</b>")).toHaveProperty("error");
    expect(parseStaffTags("=HYPERLINK(1)")).toHaveProperty("error");
    expect(parseStaffTags("-cmd")).toHaveProperty("error");
    expect(parseStaffTags("a".repeat(25))).toHaveProperty("error");
    expect(parseStaffTags(Array.from({ length: 11 }, (_, i) => `t${i}`).join(","))).toHaveProperty("error");
  });
});

describe("parseCustomerQuery", () => {
  it("defaults", () => {
    expect(parseCustomerQuery({})).toEqual({ q: "", filter: "all", sort: "recent", page: 1, tag: null });
  });
  it("reads known values and refuses others", () => {
    expect(parseCustomerQuery({ q: "  Ayesha  Khan ", filter: "risky", sort: "spent", page: "3", tag: "Wholesale" })).toEqual({ q: "Ayesha Khan", filter: "risky", sort: "spent", page: 3, tag: "Wholesale" });
    expect(parseCustomerQuery({ filter: "drop", sort: "id;--", page: "0", tag: "<x>" })).toEqual({ q: "", filter: "all", sort: "recent", page: 1, tag: null });
    expect(parseCustomerQuery({ page: "99999" }).page).toBe(1);
    expect(parseCustomerQuery({ page: "-2" }).page).toBe(1);
    expect(parseCustomerQuery({ q: ["a", "b"] }).q).toBe("a");
    expect(parseCustomerQuery({ q: "x".repeat(200) }).q).toHaveLength(60);
  });
});

describe("phoneDigits", () => {
  it("turns local and international spellings into the stored digits", () => {
    expect(phoneDigits("0300 1234567")).toBe("923001234567");
    expect(phoneDigits("+92 300-1234567")).toBe("923001234567");
    expect(phoneDigits("4567")).toBe("4567");
  });
  it("is null for names and too-short or too-long numbers", () => {
    expect(phoneDigits("Ayesha")).toBeNull();
    expect(phoneDigits("123")).toBeNull();
    expect(phoneDigits("1".repeat(14))).toBeNull();
  });
});
