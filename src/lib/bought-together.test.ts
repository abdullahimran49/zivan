import { describe, expect, it } from "vitest";
import { BOUGHT_TOGETHER_RULES, boughtTogetherFrom, withoutRepeats, type PairCount } from "./bought-together";

const piece = (id: string, stock = 5) => ({ id, stock });
const pool = ["a", "b", "c", "d", "e", "f", "g"].map((id) => piece(id));

describe("boughtTogetherFrom", () => {
  it("suggests pieces ordered with this one, most shared orders first", () => {
    const pairs: PairCount[] = [
      { a: "a", b: "b", orders: 2 },
      { a: "a", b: "c", orders: 5 },
      { a: "c", b: "d", orders: 9 }, // not with "a"
    ];
    expect(boughtTogetherFrom("a", pairs, pool).map((p) => p.id)).toEqual(["c", "b"]);
  });
  it("reads a pair from either side", () => {
    expect(boughtTogetherFrom("c", [{ a: "a", b: "c", orders: 3 }], pool).map((p) => p.id)).toEqual(["a"]);
  });
  it("needs more than one shared order: once is chance", () => {
    expect(boughtTogetherFrom("a", [{ a: "a", b: "b", orders: BOUGHT_TOGETHER_RULES.minOrders - 1 }], pool)).toEqual([]);
  });
  it("leaves out pieces that are sold out or no longer live, and the piece itself", () => {
    const pairs: PairCount[] = [
      { a: "a", b: "b", orders: 4 },
      { a: "a", b: "c", orders: 4 },
      { a: "a", b: "gone", orders: 9 },
      { a: "a", b: "a", orders: 9 },
    ];
    const withSoldOut = [piece("a"), piece("b", 0), piece("c")];
    expect(boughtTogetherFrom("a", pairs, withSoldOut).map((p) => p.id)).toEqual(["c"]);
  });
  it("keeps the catalog's order on a tie, and shows at most four", () => {
    const pairs: PairCount[] = ["g", "f", "e", "d", "c", "b"].map((b) => ({ a: "a", b, orders: 3 }));
    expect(boughtTogetherFrom("a", pairs, pool).map((p) => p.id)).toEqual(["b", "c", "d", "e"]);
  });
  it("shows nothing for a piece never ordered with another", () => {
    expect(boughtTogetherFrom("a", [], pool)).toEqual([]);
  });
});

describe("withoutRepeats", () => {
  const ids = (xs: { id: string }[]) => xs.map((x) => x.id);
  it("never suggests a piece twice across the three rows", () => {
    const { look, related } = withoutRepeats([piece("a")], [piece("a"), piece("b"), piece("c")], [piece("b"), piece("d"), piece("a"), piece("e")]);
    expect(ids(look)).toEqual(["b", "c"]);
    expect(ids(related)).toEqual(["d", "e"]);
  });
  it("hides a look left with one piece, and lets its pieces show under You may also like", () => {
    const { look, related } = withoutRepeats([piece("a")], [piece("a"), piece("b")], [piece("b"), piece("c")]);
    expect(look).toEqual([]);
    expect(ids(related)).toEqual(["b", "c"]);
  });
});
