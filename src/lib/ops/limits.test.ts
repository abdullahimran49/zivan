import { describe, expect, it } from "vitest";
import { limitWarnings, type Reading } from "./limits";

const period = { start: new Date("2027-01-01T00:00:00Z"), end: new Date("2027-02-01T00:00:00Z") };
const day = (d: number) => new Date(Date.UTC(2027, 0, d));
const compute = (used: number): Reading => ({ id: "neon-compute", used, monthly: true });
const GB = 1_000_000_000;

describe("free plan limits", () => {
  it("says nothing while the month will end within the limit", () => {
    expect(limitWarnings([compute(30)], period, day(12))).toEqual([]);
    // 70 hours on the 29th is a safe pace, not a problem.
    expect(limitWarnings([compute(70)], period, day(29))).toEqual([]);
  });

  it("warns early when the pace would use up the month, with the day it runs out", () => {
    const [w] = limitWarnings([compute(50)], period, day(11));
    expect(w).toMatchObject({ id: "neon-compute", level: "warn" });
    expect(w.runsOut?.toISOString().slice(0, 10)).toBe("2027-01-21");
    expect(w.text).toContain("50 of 100 hours used (50%)");
    expect(w.text).toContain("runs out on 2027-01-21");
  });

  it("is urgent when little is left, or when it runs out within days", () => {
    expect(limitWarnings([compute(86)], period, day(31))[0].level).toBe("urgent");
    expect(limitWarnings([compute(80)], period, day(17))[0].level).toBe("urgent");
  });

  it("does not forecast from the first days of a month", () => {
    expect(limitWarnings([compute(10)], period, day(2))).toEqual([]);
  });

  it("warns about storage by size alone, since it never starts again", () => {
    expect(limitWarnings([{ id: "r2-storage", used: 5 * GB, monthly: false }], null, day(12))).toEqual([]);
    const [w] = limitWarnings([{ id: "neon-storage", used: 0.65 * GB, monthly: false }], null, day(12));
    expect(w).toMatchObject({ level: "warn", runsOut: null });
    expect(w.text).toContain("0.7 of 1.0 GB used (65%)");
  });

  it("puts the most urgent first", () => {
    const list = limitWarnings([{ id: "r2-storage", used: 7 * GB, monthly: false }, compute(90)], period, day(20));
    expect(list.map((w) => w.id)).toEqual(["neon-compute", "r2-storage"]);
  });
});
