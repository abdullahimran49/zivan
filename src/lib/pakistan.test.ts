import { describe, expect, it } from "vitest";
import { formatPkMobile, normaliseCity, normalisePkMobile, orderCode } from "./pakistan";

describe("normalisePkMobile", () => {
  it.each([
    "03001234567",
    "3001234567",
    "923001234567",
    "+92 300 1234567",
    "0092-300-1234567",
    "(0300) 123-4567",
    "+92 0300 1234567",
    "+920300-1234567",
    "۰۳۰۰۱۲۳۴۵۶۷",
  ])("accepts %s", (input) => {
    expect(normalisePkMobile(input)).toBe("+923001234567");
  });

  it.each(["", "0300123456", "030012345678", "04235761234", "+44 7700 900123", "0300abcdefg", "0300 123 4567 ext 2", "9230012345678"])("rejects %s", (input) => {
    expect(normalisePkMobile(input)).toBeNull();
  });
});

describe("formatting", () => {
  it("shows mobiles the local way", () => {
    expect(formatPkMobile("+923001234567")).toBe("0300 1234567");
  });
  it("matches known city spellings and keeps others tidy", () => {
    expect(normaliseCity("  lahore ")).toBe("Lahore");
    expect(normaliseCity("rahim  yar khan")).toBe("Rahim Yar Khan");
    expect(normaliseCity("Chak 45")).toBe("Chak 45");
  });
  it("prefixes order numbers", () => {
    expect(orderCode(10042)).toBe("ZV-10042");
  });
});
