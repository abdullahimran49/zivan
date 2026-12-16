import { describe, expect, it } from "vitest";
import { maskEmail, normaliseCode, normaliseEmail, parseAddress, parseName, safeNext } from "./rules";

describe("normaliseEmail", () => {
  it("lower-cases and trims real addresses", () => {
    expect(normaliseEmail("  Ayesha.Khan+zivan@Gmail.com ")).toBe("ayesha.khan+zivan@gmail.com");
    expect(normaliseEmail("o'brien@mail.co.uk")).toBe("o'brien@mail.co.uk");
  });
  it("refuses anything that is not one plain address", () => {
    for (const v of ["", "ayesha", "a@b", "a b@c.com", "a@b..com", "x..y@mail.com", "<a@b.com>", "a@b.com, c@d.com", "a@b.com\r\nBcc: x@y.com", `${"a".repeat(65)}@b.com`, 42, null]) {
      expect(normaliseEmail(v), String(v)).toBeNull();
    }
  });
});

describe("normaliseCode", () => {
  it("accepts six digits as typed", () => {
    expect(normaliseCode("123456")).toBe("123456");
    expect(normaliseCode(" 123 456 ")).toBe("123456");
    expect(normaliseCode("123-456")).toBe("123456");
  });
  it("refuses anything else", () => {
    for (const v of ["12345", "1234567", "12a456", "", null]) expect(normaliseCode(v), String(v)).toBeNull();
  });
});

describe("safeNext", () => {
  it("keeps paths on the shop", () => {
    expect(safeNext("/checkout")).toBe("/checkout");
    expect(safeNext("/account/addresses?added=1")).toBe("/account/addresses?added=1");
  });
  it("never sends the shopper to another site", () => {
    for (const v of ["//evil.com", "/\\evil.com", "https://evil.com", "javascript:alert(1)", "evil.com", "/../admin", "/a b", "", undefined, "/x".repeat(150)]) {
      expect(safeNext(v), String(v)).toBe("/account");
    }
  });
});

it("maskEmail shows enough to recognise it", () => {
  expect(maskEmail("ayesha@gmail.com")).toBe("ay•••@gmail.com");
  expect(maskEmail("a@b.co")).toBe("a•••@b.co");
});

describe("parseAddress", () => {
  it("tidies and accepts a delivery address", () => {
    expect(parseAddress({ name: "  Ayesha   Khan ", phone: "0300 1234567", line1: "House 5, Street 9", area: "", city: "lahore" })).toEqual({
      ok: true,
      address: { name: "Ayesha Khan", phone: "+923001234567", line1: "House 5, Street 9", area: null, city: "Lahore" },
    });
  });
  it("says what is missing", () => {
    expect(parseAddress({ name: "A", phone: "123", line1: "x", city: "" })).toEqual({
      ok: false,
      errors: { name: expect.any(String), phone: expect.any(String), line1: expect.any(String), city: expect.any(String) },
    });
  });
  it("takes only a listed city, read through short forms", () => {
    const at = (city: string) => parseAddress({ name: "Ayesha Khan", phone: "0300 1234567", line1: "House 5, Street 9", city });
    expect(at("Lahorre")).toEqual({ ok: false, errors: { city: expect.stringMatching(/from the list/) } });
    expect(at("pindi")).toMatchObject({ ok: true, address: { city: "Rawalpindi" } });
  });
  it("drops control characters and caps lengths", () => {
    const r = parseAddress({ name: "Sana\u0000 Ali", phone: "03001234567", line1: "x".repeat(500), city: "Karachi" });
    expect(r.ok && r.address.name).toBe("Sana Ali");
    expect(r.ok && r.address.line1.length).toBe(160);
  });
});

it("parseName allows empty, refuses markup", () => {
  expect(parseName("  ")).toEqual({ ok: true, name: null });
  expect(parseName("Sana Ali")).toEqual({ ok: true, name: "Sana Ali" });
  expect(parseName("<b>Sana</b>")).toMatchObject({ ok: false });
});
