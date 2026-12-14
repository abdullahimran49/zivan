import { describe, expect, it } from "vitest";
import { bucketKeys, change, MAX_RANGE_DAYS, parseDay, parseLine, parsePeriod, periodQuery, pkDay, pkDayStart, share } from "./report-period";

// 3 Dec 2026, 23:30 in Karachi = 18:30 UTC.
const lateEvening = new Date("2026-12-03T18:30:00Z");
// 4 Dec 2026, 00:30 in Karachi = 3 Dec 19:30 UTC: already the next day in Pakistan.
const justAfterMidnight = new Date("2026-12-03T19:30:00Z");

describe("Pakistan days", () => {
  it("starts a day at midnight Karachi time (19:00 UTC the day before)", () => {
    expect(pkDayStart("2026-12-04").toISOString()).toBe("2026-12-03T19:00:00.000Z");
    expect(pkDay(lateEvening)).toBe("2026-12-03");
    expect(pkDay(justAfterMidnight)).toBe("2026-12-04");
  });

  it("reads only real dates written as YYYY-MM-DD", () => {
    expect(parseDay("2026-02-28")).toBe("2026-02-28");
    for (const bad of ["2026-02-30", "2026-13-01", "2026-1-5", "05-12-2026", "2026-12-03T00:00", "", null, 20261203, "2026-12-03' OR 1=1"]) expect(parseDay(bad)).toBeNull();
    expect(parseDay("2028-02-29")).toBe("2028-02-29");
  });
});

describe("periods", () => {
  it("today runs midnight to midnight in Pakistan and compares with yesterday", () => {
    const { period } = parsePeriod({ period: "today" }, justAfterMidnight);
    expect(period.firstDay).toBe("2026-12-04");
    expect(period.from.toISOString()).toBe("2026-12-03T19:00:00.000Z");
    expect(period.to.toISOString()).toBe("2026-12-04T19:00:00.000Z");
    expect(period.prevFrom.toISOString()).toBe("2026-12-02T19:00:00.000Z");
    expect(period.days).toBe(1);
  });

  it("the last 7 and 30 days include today", () => {
    expect(parsePeriod({ period: "7d" }, lateEvening).period).toMatchObject({ firstDay: "2026-11-27", lastDay: "2026-12-03", days: 7 });
    expect(parsePeriod({ period: "30d" }, lateEvening).period).toMatchObject({ firstDay: "2026-11-04", lastDay: "2026-12-03", days: 30 });
  });

  it("this month starts on the 1st, and on the 1st it is one day long", () => {
    expect(parsePeriod({ period: "month" }, lateEvening).period).toMatchObject({ firstDay: "2026-12-01", days: 3 });
    expect(parsePeriod({ period: "month" }, new Date("2026-11-30T20:00:00Z")).period).toMatchObject({ firstDay: "2026-12-01", days: 1 });
  });

  it("falls back to the last 7 days for anything unknown", () => {
    expect(parsePeriod({}, lateEvening).period.key).toBe("7d");
    expect(parsePeriod({ period: "forever" }, lateEvening).period.key).toBe("7d");
  });

  it("accepts a custom range and stops it at today", () => {
    const r = parsePeriod({ period: "custom", from: "2026-11-01", to: "2027-01-31" }, lateEvening);
    expect(r.error).toBeUndefined();
    expect(r.period).toMatchObject({ key: "custom", firstDay: "2026-11-01", lastDay: "2026-12-03", days: 33 });
  });

  it.each([
    [{ from: "2026-12-01" }, /both dates/],
    [{ from: "2026-12-05", to: "2026-12-01" }, /after the end/],
    [{ from: "2019-01-01", to: "2019-02-01" }, /start from/],
    [{ from: "2027-01-01", to: "2027-01-02" }, /future/],
    [{ from: "2024-01-01", to: "2026-12-03" }, new RegExp(`at most ${MAX_RANGE_DAYS}`)],
  ])("refuses a bad custom range %j", (range, message) => {
    const r = parsePeriod({ period: "custom", ...range }, lateEvening);
    expect(r.error).toMatch(message);
    expect(r.period.key).toBe("7d");
  });

  it("compares with the period of the same length just before", () => {
    const { period } = parsePeriod({ period: "custom", from: "2026-11-10", to: "2026-11-19" }, lateEvening);
    expect(period.prevTo.getTime()).toBe(period.from.getTime());
    expect(period.from.getTime() - period.prevFrom.getTime()).toBe(period.to.getTime() - period.from.getTime());
  });
});

describe("chart buckets", () => {
  it("lists every day, so quiet days show as zero", () => {
    const { period } = parsePeriod({ period: "7d" }, lateEvening);
    expect(bucketKeys(period)).toEqual(["2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03"]);
  });
  it("switches to months past two months, across a year end", () => {
    const { period } = parsePeriod({ period: "custom", from: "2025-11-15", to: "2026-02-10" }, lateEvening);
    expect(period.bucket).toBe("month");
    expect(bucketKeys(period)).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
  });
});

describe("comparisons", () => {
  it("gives a whole-percent change, and none from zero", () => {
    expect(change(150, 100)).toBe(50);
    expect(change(50, 100)).toBe(-50);
    expect(change(0, 0)).toBe(0);
    expect(change(10, 0)).toBeNull();
    expect(share(1, 3)).toBe(33);
    expect(share(5, 0)).toBe(0);
  });
  it("reads the line filter strictly", () => {
    expect(parseLine("SILVER")).toBe("SILVER");
    expect(parseLine("silver")).toBeNull();
    expect(parseLine(["SILVER"])).toBeNull();
  });
  it("writes the period back into links", () => {
    const { period } = parsePeriod({ period: "custom", from: "2026-11-01", to: "2026-11-05" }, lateEvening);
    expect(periodQuery(period, "FASHION").toString()).toBe("period=custom&from=2026-11-01&to=2026-11-05&line=FASHION");
  });
});
