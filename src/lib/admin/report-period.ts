/**
 * Report periods for the sales dashboard, in Pakistan time (UTC+5 all year, no daylight saving).
 * Pure, so the boundaries are unit-tested. Every period compares with the one just before it of the
 * same length. Dates outside the shop's life or ranges over a year are refused, not guessed at.
 */

export const PK_OFFSET_MS = 5 * 3_600_000;
const DAY_MS = 86_400_000;
export const MAX_RANGE_DAYS = 366;
export const EARLIEST_DAY = "2024-01-01";

export const periodKeys = ["today", "7d", "30d", "month", "custom"] as const;
export type PeriodKey = (typeof periodKeys)[number];

export const periodLabels: Record<PeriodKey, string> = {
  today: "Today",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  month: "This month",
  custom: "Custom",
};

export type Line = "SILVER" | "FASHION" | null;

export type Period = {
  key: PeriodKey;
  /** First instant included. */
  from: Date;
  /** First instant not included. */
  to: Date;
  prevFrom: Date;
  prevTo: Date;
  /** First and last day included, as YYYY-MM-DD in Pakistan time. */
  firstDay: string;
  lastDay: string;
  days: number;
  /** Chart buckets: by day up to two months, by month beyond. */
  bucket: "day" | "month";
};

/** Midnight in Pakistan at the start of a YYYY-MM-DD day, as a UTC instant. */
export function pkDayStart(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) - PK_OFFSET_MS);
}

/** The Pakistan calendar day an instant falls on, as YYYY-MM-DD. */
export function pkDay(instant: Date) {
  return new Date(instant.getTime() + PK_OFFSET_MS).toISOString().slice(0, 10);
}

const addDays = (day: string, n: number) => new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) + n * DAY_MS).toISOString().slice(0, 10);

/** A real calendar date written strictly as YYYY-MM-DD, or null. Rejects 2026-02-30 and the like. */
export function parseDay(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}

function build(key: PeriodKey, firstDay: string, lastDay: string): Period {
  const from = pkDayStart(firstDay);
  const to = pkDayStart(addDays(lastDay, 1));
  const days = Math.round((to.getTime() - from.getTime()) / DAY_MS);
  const length = to.getTime() - from.getTime();
  return {
    key,
    from,
    to,
    prevFrom: new Date(from.getTime() - length),
    prevTo: from,
    firstDay,
    lastDay,
    days,
    bucket: days <= 62 ? "day" : "month",
  };
}

export type PeriodResult = { period: Period; error?: string };

/**
 * The period asked for in the address (?period=7d, or ?period=custom&from=…&to=…). Anything
 * missing or malformed falls back to the last 7 days, with a message for a bad custom range.
 */
export function parsePeriod(params: { period?: string; from?: string; to?: string }, now = new Date()): PeriodResult {
  const today = pkDay(now);
  const key = (periodKeys as readonly string[]).includes(params.period ?? "") ? (params.period as PeriodKey) : "7d";
  switch (key) {
    case "today":
      return { period: build("today", today, today) };
    case "30d":
      return { period: build("30d", addDays(today, -29), today) };
    case "month":
      return { period: build("month", `${today.slice(0, 8)}01`, today) };
    case "custom": {
      const from = parseDay(params.from);
      const to = parseDay(params.to);
      const fallback = build("7d", addDays(today, -6), today);
      if (!from || !to) return { period: fallback, error: "Enter both dates as day, month and year." };
      if (from > to) return { period: fallback, error: "The start date is after the end date." };
      if (from < EARLIEST_DAY) return { period: fallback, error: `Reports start from ${EARLIEST_DAY}.` };
      if (from > today) return { period: fallback, error: "The start date is in the future." };
      const end = to > today ? today : to;
      const period = build("custom", from, end);
      if (period.days > MAX_RANGE_DAYS) return { period: fallback, error: `Choose a range of at most ${MAX_RANGE_DAYS} days.` };
      return { period };
    }
    default:
      return { period: build("7d", addDays(today, -6), today) };
  }
}

export const parseLine = (value: unknown): Line => (value === "SILVER" || value === "FASHION" ? value : null);

/** Every bucket key in the period, so days with no sales still show as zero. */
export function bucketKeys(period: Period) {
  const keys: string[] = [];
  if (period.bucket === "day") {
    for (let d = period.firstDay; d <= period.lastDay; d = addDays(d, 1)) keys.push(d);
  } else {
    let [y, m] = [+period.firstDay.slice(0, 4), +period.firstDay.slice(5, 7)];
    const last = period.lastDay.slice(0, 7);
    for (;;) {
      const key = `${y}-${String(m).padStart(2, "0")}`;
      keys.push(key);
      if (key >= last) break;
      [y, m] = m === 12 ? [y + 1, 1] : [y, m + 1];
    }
  }
  return keys;
}

/** Change against the previous period as a whole percent; null when there was nothing to compare with. */
export function change(current: number, previous: number) {
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / previous) * 100);
}

/** Safe share as a whole percent (0 when the whole is 0). */
export const share = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

/** The address parameters for a period and line, for links and exports. */
export function periodQuery(period: Period, line: Line) {
  const q = new URLSearchParams({ period: period.key });
  if (period.key === "custom") {
    q.set("from", period.firstDay);
    q.set("to", period.lastDay);
  }
  if (line) q.set("line", line);
  return q;
}
