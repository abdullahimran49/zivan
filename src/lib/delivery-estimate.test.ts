import { describe, expect, it } from "vitest";
import { addWorkingDays, arrivalWindow, estimateFor, windowText } from "./delivery-estimate";
import type { ShopperDelivery } from "./store-settings";

const day = (s: string) => new Date(`${s}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

describe("working days", () => {
  it("skip Sundays", () => {
    // Fri 11 Dec 2026: +1 is Sat 12, +2 is Mon 14 (Sun 13 skipped).
    expect(iso(addWorkingDays(day("2026-12-11"), 1))).toBe("2026-12-12");
    expect(iso(addWorkingDays(day("2026-12-11"), 2))).toBe("2026-12-14");
    expect(iso(addWorkingDays(day("2026-12-11"), 0))).toBe("2026-12-11");
  });

  it("count from the day in Pakistan, not in UTC", () => {
    // 21:30 UTC on Sat 12 Dec is already Sun 13 Dec in Pakistan (UTC+5).
    const w = arrivalWindow(new Date("2026-12-12T21:30:00Z"), { min: 2, max: 5 });
    expect([iso(w.from), iso(w.to)]).toEqual(["2026-12-15", "2026-12-18"]);
  });

  it("reads as a short range, or one day", () => {
    expect(windowText({ from: day("2026-12-15"), to: day("2026-12-18") })).toBe("Tue 15 Dec – Fri 18 Dec");
    expect(windowText({ from: day("2026-12-15"), to: day("2026-12-15") })).toBe("Tue 15 Dec");
  });
});

describe("estimateFor", () => {
  const delivery: ShopperDelivery = {
    standardFeeMinor: 250_00,
    standardDays: { min: 2, max: 5 },
    freeOverMinor: 5_000_00,
    zones: [{ cities: ["Lahore"], feeMinor: 150_00, days: { min: 1, max: 2 } }],
  };

  it("uses the city's zone, matched however it is typed", () => {
    expect(estimateFor(" lahore ", 1_850_00, delivery)).toEqual({ feeMinor: 150_00, free: false, days: { min: 1, max: 2 }, zoned: true });
  });

  it("uses the standard fee and days anywhere else", () => {
    expect(estimateFor("Skardu", 1_850_00, delivery)).toEqual({ feeMinor: 250_00, free: false, days: { min: 2, max: 5 }, zoned: false });
  });

  it("is free for a piece at the free-delivery size", () => {
    expect(estimateFor("Karachi", 6_450_00, delivery)).toMatchObject({ feeMinor: 0, free: true });
  });
});
