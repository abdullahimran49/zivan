import { describe, expect, it } from "vitest";
import { formatPkDateTime, parsePkDateTime, pkDateTimeInput, scheduleError } from "./schedule";

describe("scheduled publishing times", () => {
  it("reads a datetime-local value as Pakistan time (UTC+5)", () => {
    expect(parsePkDateTime("2026-12-20T10:00")?.toISOString()).toBe("2026-12-20T05:00:00.000Z");
    expect(parsePkDateTime("2027-01-01T02:30")?.toISOString()).toBe("2026-12-31T21:30:00.000Z");
  });

  it("refuses values that are not a real date and time", () => {
    for (const v of ["", "2026-02-31T10:00", "2026-13-01T10:00", "2026-12-20T24:00", "2026-12-20 10:00", "2026-12-20T10:00:00Z", 5, null]) {
      expect(parsePkDateTime(v)).toBeNull();
    }
  });

  it("round-trips through the form value and formats for people", () => {
    const at = parsePkDateTime("2026-12-20T13:05")!;
    expect(pkDateTimeInput(at)).toBe("2026-12-20T13:05");
    expect(formatPkDateTime(at)).toBe("20 Dec 2026, 1:05 pm");
    expect(formatPkDateTime(parsePkDateTime("2026-12-20T00:00")!)).toBe("20 Dec 2026, 12:00 am");
  });

  it("needs a time at least 5 minutes ahead and within a year", () => {
    const now = new Date("2026-12-13T10:00:00Z");
    expect(scheduleError(null, now)).toMatch(/Choose the date/);
    expect(scheduleError(new Date("2026-12-13T10:03:00Z"), now)).toMatch(/5 minutes/);
    expect(scheduleError(new Date("2026-12-13T10:30:00Z"), now)).toBeNull();
    expect(scheduleError(new Date("2027-12-14T10:00:00Z"), now)).toMatch(/within the next year/);
  });

  it("offers only the times the scheduler runs, so a piece is never late", () => {
    const now = new Date("2026-12-13T10:00:00Z");
    expect(scheduleError(parsePkDateTime("2026-12-20T18:00"), now)).toBeNull();
    expect(scheduleError(parsePkDateTime("2026-12-20T18:30"), now)).toBeNull();
    expect(scheduleError(parsePkDateTime("2026-12-20T18:10"), now)).toMatch(/hour or half hour/);
  });
});
