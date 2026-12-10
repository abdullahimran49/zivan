import { describe, expect, it } from "vitest";
import { bulkSummary, canBulk, endMarkdownVariant, markdownVariant, MAX_BULK, parseBulkRequest, parseQuickEdit } from "./bulk-edit";

const id = (n: number) => `cl${String(n).padStart(20, "0")}`;

describe("parseBulkRequest", () => {
  it("accepts an action and ticked ids, without repeats", () => {
    expect(parseBulkRequest({ action: "archive", ids: [id(1), id(1), id(2)] })).toEqual({ ok: true, request: { action: "archive", ids: [id(1), id(2)] } });
  });
  it("needs a known action and at least one real id, and caps how many", () => {
    expect(parseBulkRequest({ action: "delete", ids: [id(1)] })).toMatchObject({ ok: false });
    expect(parseBulkRequest({ action: "hide", ids: ["'; drop table", ""] })).toEqual({ ok: false, error: "Tick at least one piece first." });
    expect(parseBulkRequest({ action: "hide", ids: Array.from({ length: MAX_BULK + 1 }, (_, i) => id(i)) })).toMatchObject({ ok: false, error: expect.stringContaining("up to 100") });
  });
  it("a markdown needs 5% to 90%; adding needs a collection", () => {
    expect(parseBulkRequest({ action: "markdown", ids: [id(1)], percent: "20" })).toEqual({ ok: true, request: { action: "markdown", ids: [id(1)], percent: 20 } });
    for (const percent of ["", "4", "91", "20.5", "-10", "abc"]) expect(parseBulkRequest({ action: "markdown", ids: [id(1)], percent }), percent).toMatchObject({ ok: false });
    expect(parseBulkRequest({ action: "addToCollection", ids: [id(1)], collectionId: "" })).toEqual({ ok: false, error: "Choose a collection." });
    expect(parseBulkRequest({ action: "addToCollection", ids: [id(1)], collectionId: id(9) })).toMatchObject({ ok: true, request: { collectionId: id(9) } });
  });
});

describe("markdowns", () => {
  it("take a percentage off, rounded to Rs 10, showing the old price", () => {
    expect(markdownVariant({ priceMinor: 1850_00, compareAtMinor: null }, 20)).toEqual({ priceMinor: 1480_00, compareAtMinor: 1850_00 });
    expect(markdownVariant({ priceMinor: 999_00, compareAtMinor: null }, 15)).toEqual({ priceMinor: 850_00, compareAtMinor: 999_00 });
  });
  it("never stack: a second markdown starts from the old price", () => {
    const once = markdownVariant({ priceMinor: 2000_00, compareAtMinor: null }, 10)!;
    expect(markdownVariant(once, 30)).toEqual({ priceMinor: 1400_00, compareAtMinor: 2000_00 });
  });
  it("skip prices too small to mark down", () => {
    expect(markdownVariant({ priceMinor: 15_00, compareAtMinor: null }, 10)).toBeNull();
    expect(markdownVariant({ priceMinor: 100_00, compareAtMinor: null }, 90)).toEqual({ priceMinor: 10_00, compareAtMinor: 100_00 });
  });
  it("end by going back to the old price", () => {
    expect(endMarkdownVariant({ priceMinor: 1480_00, compareAtMinor: 1850_00 })).toEqual({ priceMinor: 1850_00, compareAtMinor: null });
    expect(endMarkdownVariant({ priceMinor: 1480_00, compareAtMinor: null })).toBeNull();
  });
});

describe("parseQuickEdit", () => {
  const v = id(5);
  it("reads price in rupees and stock", () => {
    expect(parseQuickEdit([{ variantId: v, price: "Rs 1,850", stock: "7", stockWas: "5" }], true)).toEqual({ ok: true, rows: [{ variantId: v, priceMinor: 1850_00, stock: 7, stockWas: 5 }] });
  });
  it("ignores price for pieces priced by the silver rate", () => {
    expect(parseQuickEdit([{ variantId: v, price: "nonsense", stock: "0", stockWas: "3" }], false)).toEqual({ ok: true, rows: [{ variantId: v, priceMinor: null, stock: 0, stockWas: 3 }] });
  });
  it("says what is wrong, per box", () => {
    expect(parseQuickEdit([{ variantId: v, price: "0", stock: "-1", stockWas: "2" }], true)).toEqual({
      ok: false,
      errors: { [`${v}.price`]: expect.any(String), [`${v}.stock`]: expect.any(String) },
    });
    expect(parseQuickEdit([{ variantId: v, price: "100", stock: "10000", stockWas: "2" }], true)).toMatchObject({ ok: false });
    expect(parseQuickEdit([{ variantId: "x", price: "100", stock: "1", stockWas: "1" }], true)).toEqual({ ok: false, errors: { form: "This piece changed. Reload the page." } });
  });
});

it("roles: Owners and Managers do bulk actions; Uploaders never", () => {
  expect(canBulk("MANAGER", "publish")).toBe(true);
  expect(canBulk("UPLOADER", "archive")).toBe(false);
  expect(canBulk("UPLOADER", "addToCollection")).toBe(false);
  expect(canBulk("PACKER", "markdown")).toBe(false);
});

it("bulkSummary names what was not changed, and why", () => {
  expect(bulkSummary("publish", { changed: ["a", "b"], skipped: [] })).toBe("2 pieces put live.");
  expect(bulkSummary("publish", { changed: ["a"], skipped: [{ name: "Mira Drops", reason: "add a photo first" }] })).toBe("1 piece put live. Not changed: Mira Drops (add a photo first).");
  expect(bulkSummary("archive", { changed: [], skipped: [] })).toBe("Nothing changed.");
});
