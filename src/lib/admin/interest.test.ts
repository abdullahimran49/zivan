import { describe, expect, it } from "vitest";
import { INTEREST_RULES, viewedNotBought } from "./interest";

describe("viewedNotBought", () => {
  const row = (name: string, viewers: number, buyers: number) => ({ name, viewers, buyers });

  it("flags pieces many open but few order, against the shop's own average, most missed first", () => {
    // Average: 40 buyers of 419 viewers, about 9.5%. Half of that is about 4.8%.
    const { averagePct, rows } = viewedNotBought([
      row("Popular and selling", 200, 30),
      row("Looked at, rarely bought", 100, 2), // 2%: flagged, 10 expected, 8 missed
      row("Looked at, never bought", 60, 0), // 0%: flagged, 6 expected, 6 missed
      row("Just under half", 40, 2), // 5%: above half the average, kept out
      row("Too few to judge", INTEREST_RULES.minViewers - 1, 0),
    ].concat([row("Filler", 0, 6)]));
    expect(averagePct).toBe(9.5);
    expect(rows.map((r) => [r.name, r.expected, r.missed])).toEqual([
      ["Looked at, rarely bought", 10, 8],
      ["Looked at, never bought", 6, 6],
    ]);
  });

  it("flags nothing while nobody has ordered", () => {
    expect(viewedNotBought([row("A", 100, 0), row("B", 50, 0)])).toEqual({ averagePct: 0, rows: [] });
    expect(viewedNotBought([])).toEqual({ averagePct: 0, rows: [] });
  });
});
