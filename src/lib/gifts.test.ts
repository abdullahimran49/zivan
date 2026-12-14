import { describe, expect, it } from "vitest";
import { giftCollections, products } from "./catalog-sample";
import { GIFT_EDITS, giftEdit, giftEditsIn, inPriceBand, isCollectionEdit, piecesInBand } from "./gifts";
import { rupees } from "./money";

describe("gift edits", () => {
  it("cover the plan's occasions, recipients and price bands, with unique URL-safe slugs", () => {
    expect(giftEditsIn("occasion").map((e) => e.slug)).toEqual(["eid", "wedding", "birthday", "anniversary"]);
    expect(giftEditsIn("recipient").length).toBeGreaterThan(0);
    expect(giftEditsIn("price").length).toBe(4);
    const slugs = GIFT_EDITS.map((e) => e.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const s of slugs) expect(s).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("looks edits up by slug only", () => {
    expect(giftEdit("eid")?.title).toBe("Eid gifts");
    for (const bad of ["", "EID", "eid/", "__proto__", "constructor", "../eid"]) expect(giftEdit(bad)).toBeNull();
  });

  it("price bands meet without gaps or overlaps above Rs 10,000", () => {
    const at = (rs: number) => giftEditsIn("price").filter((e) => inPriceBand(e, rupees(rs))).map((e) => e.slug);
    expect(at(2999)).toEqual(["under-rs-3000", "under-rs-5000", "under-rs-10000"]);
    expect(at(3000)).toEqual(["under-rs-5000", "under-rs-10000"]);
    expect(at(9999)).toEqual(["under-rs-10000"]);
    expect(at(10000)).toEqual(["luxury"]);
    expect(at(250000)).toEqual(["luxury"]);
  });

  it("lists in-stock pieces of a band first, sold-out ones last", () => {
    const edit = giftEdit("under-rs-5000")!;
    const list = [
      { id: "a", priceMinor: rupees(4000), stock: 0 },
      { id: "b", priceMinor: rupees(6000), stock: 5 },
      { id: "c", priceMinor: rupees(1000), stock: 2 },
    ];
    expect(piecesInBand(edit, list).map((p) => p.id)).toEqual(["c", "a"]);
  });
});

describe("the demo gift collections", () => {
  it("exist for every occasion and recipient edit and name real pieces", () => {
    const known = new Set(products.map((p) => p.slug));
    expect(giftCollections.map((c) => c.slug).sort()).toEqual(GIFT_EDITS.filter(isCollectionEdit).map((e) => e.slug).sort());
    for (const c of giftCollections) {
      expect(c.slugs.length).toBeGreaterThan(0);
      for (const s of c.slugs) expect(known.has(s), `${c.slug}: ${s}`).toBe(true);
    }
  });
});
