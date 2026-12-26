import { describe, expect, it } from "vitest";
import { optionName, optionTexts, shownOption } from "./options";

const row = (size: string | null, colour: string | null = null) => ({ size, colour });

describe("optionTexts", () => {
  it("names sizes, leaving out a colour they all share", () => {
    expect(optionTexts([row("7", "Gold"), row("8", "Gold")])).toEqual([{ short: "7", full: "Size 7" }, { short: "8", full: "Size 8" }]);
  });
  it("names colours when that is all that differs", () => {
    expect(optionTexts([row(null, "Gold"), row(null, "Rose gold")]).map((t) => t?.full)).toEqual(["Gold", "Rose gold"]);
  });
  it("names both when the same size comes in two colours", () => {
    expect(optionTexts([row("7", "Gold"), row("7", "Silver")])).toEqual([{ short: "7, Gold", full: "Size 7, Gold" }, { short: "7, Silver", full: "Size 7, Silver" }]);
  });
  it("offers no choice for one option, or options with no names", () => {
    expect(optionTexts([row("7", "Gold")])).toEqual([null]);
    expect(optionTexts([row(null), row(" ")])).toEqual([null, null]);
  });
});

describe("optionName", () => {
  it("follows what differs", () => {
    expect(optionName([row("7"), row("8")], true)).toBe("Ring size");
    expect(optionName([row("16 in"), row("18 in")], false)).toBe("Size");
    expect(optionName([row(null, "Gold"), row(null, "Silver")], true)).toBe("Colour");
    expect(optionName([row("7", "Gold"), row("7", "Silver")], true)).toBe("Size and colour");
  });
});

describe("shownOption", () => {
  const v = (priceMinor: number, stock = 1, isDefault = false) => ({ priceMinor, stock, isDefault });
  it("keeps the usual option when every price is the same", () => {
    expect(shownOption([v(100), v(100, 1, true)])).toEqual({ option: v(100, 1, true), from: false });
  });
  it("shows the cheapest that can be bought, as a starting price", () => {
    expect(shownOption([v(300, 1, true), v(200), v(100, 0)])).toEqual({ option: v(200), from: true });
  });
  it("is not a starting price when the options left all cost the same", () => {
    expect(shownOption([v(300, 1, true), v(100, 0)])).toEqual({ option: v(300, 1, true), from: false });
  });
  it("still shows a price once everything has sold out", () => {
    expect(shownOption([v(300, 0, true), v(100, 0)])).toEqual({ option: v(100, 0), from: true });
    expect(shownOption([])).toEqual({ option: undefined, from: false });
  });
});
