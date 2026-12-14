import { describe, expect, it } from "vitest";
import { emptyWishlist, isSaved, MAX_WISHLIST, parseIdsRequest, parseWishlist, removeAll, removeSaved, toggleSaved } from "./wishlist";

const id = (n: number) => `cmproduct${String(n).padStart(6, "0")}`;

describe("saving pieces", () => {
  it("saves newest first and unsaves on a second tap", () => {
    let list = toggleSaved(emptyWishlist, id(1), 1);
    list = toggleSaved(list, id(2), 2);
    expect(list.items.map((i) => i.productId)).toEqual([id(2), id(1)]);
    expect(isSaved(list, id(1))).toBe(true);
    list = toggleSaved(list, id(1), 3);
    expect(isSaved(list, id(1))).toBe(false);
    expect(list.items).toHaveLength(1);
  });

  it("ignores ids that are not product ids", () => {
    for (const bad of ["", "UPPER-CASE-ID", "<script>", "a".repeat(41), "short"]) expect(toggleSaved(emptyWishlist, bad)).toBe(emptyWishlist);
  });

  it("keeps at most the newest pieces", () => {
    let list = emptyWishlist;
    for (let n = 0; n < MAX_WISHLIST + 5; n++) list = toggleSaved(list, id(n), n);
    expect(list.items).toHaveLength(MAX_WISHLIST);
    expect(list.items[0].productId).toBe(id(MAX_WISHLIST + 4));
    expect(isSaved(list, id(0))).toBe(false);
  });

  it("removes one or several pieces", () => {
    const list = [1, 2, 3].reduce((l, n) => toggleSaved(l, id(n), n), emptyWishlist);
    expect(removeSaved(list, id(2)).items.map((i) => i.productId)).toEqual([id(3), id(1)]);
    expect(removeAll(list, [id(1), id(3)]).items.map((i) => i.productId)).toEqual([id(2)]);
  });
});

describe("reading a stored wishlist", () => {
  it("reads back what was saved", () => {
    const list = toggleSaved(toggleSaved(emptyWishlist, id(1), 10), id(2), 20);
    expect(parseWishlist(JSON.stringify(list))).toEqual(list);
  });

  it("drops anything malformed, repeated or excessive", () => {
    for (const raw of [null, "", "not json", "null", "[]", '{"items":"x"}', '{"items":null}']) expect(parseWishlist(raw)).toEqual(emptyWishlist);
    const raw = JSON.stringify({
      items: [
        { productId: id(1), addedAt: 1 },
        { productId: id(1), addedAt: 2 },
        { productId: "<img src=x>", addedAt: 3 },
        { productId: id(2), addedAt: "yesterday" },
        { productId: id(3), addedAt: Infinity },
        null,
        "x",
        { productId: id(4), addedAt: 4, extra: "ignored" },
      ],
    });
    expect(parseWishlist(raw)).toEqual({ items: [{ productId: id(1), addedAt: 1 }, { productId: id(4), addedAt: 4 }] });
    const big = JSON.stringify({ items: Array.from({ length: 500 }, (_, n) => ({ productId: id(n), addedAt: n })) });
    expect(parseWishlist(big).items).toHaveLength(MAX_WISHLIST);
  });
});

describe("the endpoint's request", () => {
  it("accepts distinct valid ids up to the limit", () => {
    expect(parseIdsRequest({ ids: [id(1), id(2), id(1)] })).toEqual([id(1), id(2)]);
    expect(parseIdsRequest({ ids: [] })).toEqual([]);
  });

  it("refuses anything else", () => {
    for (const body of [null, "x", [], {}, { ids: "x" }, { ids: [1] }, { ids: ["../etc"] }, { ids: Array.from({ length: MAX_WISHLIST + 1 }, (_, n) => id(n)) }]) {
      expect(parseIdsRequest(body)).toBeNull();
    }
  });
});
