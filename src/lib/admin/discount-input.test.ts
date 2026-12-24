import { describe, expect, it } from "vitest";
import { parseCount, parsePercent, parsePkDateTime, readDiscountForm, toPkDateTime, valueText } from "./discount-input";

const form = (entries: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
};
const base = { name: "Eid sale", trigger: "code", code: "eid 25", kind: "PERCENT", value: "15", scope: "all", isActive: "on" };

describe("parsers", () => {
  it("reads percentages as basis points", () => {
    expect(parsePercent("15")).toBe(1500);
    expect(parsePercent("12.5")).toBe(1250);
    expect(parsePercent("12.5 %")).toBe(1250);
    expect(parsePercent("")).toBeNull();
    expect(parsePercent("1e2")).toBeNaN();
    expect(parsePercent("-5")).toBeNaN();
    expect(parsePercent("12.555")).toBeNaN();
  });

  it("reads whole counts", () => {
    expect(parseCount("1,000")).toBe(1000);
    expect(parseCount("")).toBeNull();
    expect(parseCount("2.5")).toBeNaN();
    expect(parseCount("12345678")).toBeNaN();
  });

  it("reads Pakistan time and writes it back", () => {
    const at = parsePkDateTime("2026-12-20T09:00");
    expect(at).toEqual(new Date("2026-12-20T04:00:00Z"));
    expect(toPkDateTime(at as Date)).toBe("2026-12-20T09:00");
    expect(parsePkDateTime("")).toBeNull();
    expect(parsePkDateTime("2026-02-31T09:00")).toBe("bad");
    expect(parsePkDateTime("2026-12-20T24:00")).toBe("bad");
    expect(parsePkDateTime("2026-12-20")).toBe("bad");
    expect(parsePkDateTime("1999-12-20T09:00")).toBe("bad");
    expect(toPkDateTime(null)).toBe("");
  });

  it("shows stored values as typed", () => {
    expect(valueText("PERCENT", 1500)).toBe("15");
    expect(valueText("PERCENT", 1250)).toBe("12.5");
    expect(valueText("BUNDLE", 1205)).toBe("12.05");
    expect(valueText("BUNDLE", 0)).toBe(""); // an old percentage set: the price must be typed again
    expect(valueText("FIXED_AMOUNT", 50000)).toBe("500");
    expect(valueText("FREE_SHIPPING", 0)).toBe("");
  });
});

describe("readDiscountForm", () => {
  it("reads a code discount", () => {
    const r = readDiscountForm(form({ ...base, usageLimit: "100", firstOrderOnly: "on", startsAt: "2026-12-20T09:00" }));
    expect("input" in r && r.input).toMatchObject({ name: "Eid sale", code: "EID25", kind: "PERCENT", value: 1500, usageLimit: 100, firstOrderOnly: true, line: null, collectionId: null, isActive: true });
  });

  it("drops code-only settings from automatic sales", () => {
    const r = readDiscountForm(form({ ...base, trigger: "automatic", usageLimit: "5", firstOrderOnly: "on", oncePerCustomer: "on" }));
    expect("input" in r && r.input).toMatchObject({ code: null, usageLimit: null, firstOrderOnly: false, oncePerCustomer: false });
  });

  it("reads the scope", () => {
    const line = readDiscountForm(form({ ...base, scope: "line:SILVER" }));
    expect("input" in line && line.input.line).toBe("SILVER");
    const coll = readDiscountForm(form({ ...base, scope: "collection:abc123def456" }));
    expect("input" in coll && coll.input.collectionId).toBe("abc123def456");
    const bad = readDiscountForm(form({ ...base, scope: "collection:../x" }));
    expect("fields" in bad && bad.fields.collectionId).toBeDefined();
    const odd = readDiscountForm(form({ ...base, scope: "nonsense" }));
    expect("fields" in odd && odd.fields.collectionId).toBeDefined();
  });

  it("reads rupees and set sizes", () => {
    const r = readDiscountForm(form({ ...base, kind: "FIXED_AMOUNT", value: "Rs 1,500", minSubtotal: "5000", maxDiscount: "5000" }));
    // A cap typed on rupees off (the box is hidden then) is not kept.
    expect("input" in r && r.input).toMatchObject({ value: 150000, minSubtotalMinor: 500000, maxDiscountMinor: null });
    const capped = readDiscountForm(form({ ...base, maxDiscount: "Rs 5,000" }));
    expect("input" in capped && capped.input.maxDiscountMinor).toBe(500000);
    const blank = readDiscountForm(form({ ...base, maxDiscount: "" }));
    expect("input" in blank && blank.input.maxDiscountMinor).toBeNull();
    const set = readDiscountForm(form({ ...base, kind: "BUNDLE", value: "20", minQuantity: "3" }));
    expect("input" in set && set.input).toMatchObject({ kind: "BUNDLE", value: 2000, minQuantity: 3 });
  });

  it("ignores a set size on other kinds and an amount on free delivery", () => {
    const r = readDiscountForm(form({ ...base, minQuantity: "3" }));
    expect("input" in r && r.input.minQuantity).toBeNull();
    const ship = readDiscountForm(form({ ...base, kind: "FREE_SHIPPING", value: "99" }));
    expect("input" in ship && ship.input.value).toBe(0);
  });

  it("says what is wrong, field by field", () => {
    const r = readDiscountForm(form({ ...base, code: "", value: "lots", minSubtotal: "x", startsAt: "soon", endsAt: "2026-13-01T00:00" }));
    expect("fields" in r && Object.keys(r.fields).sort()).toEqual(["code", "endsAt", "minSubtotalMinor", "startsAt", "value"]);
    expect(readDiscountForm(form({ ...base, kind: "BOGUS" }))).toEqual({ fields: { kind: "Choose what the discount gives." } });
    const name = readDiscountForm(form({ ...base, name: "  " }));
    expect("fields" in name && name.fields.name).toBeDefined();
    const range = readDiscountForm(form({ ...base, value: "95" }));
    expect("fields" in range && range.fields.value).toMatch(/90%/);
    const ends = readDiscountForm(form({ ...base, startsAt: "2026-12-20T09:00", endsAt: "2026-12-19T09:00" }));
    expect("fields" in ends && ends.fields.endsAt).toBeDefined();
  });
});
