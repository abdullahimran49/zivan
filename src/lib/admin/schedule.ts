import { PK_OFFSET_MS } from "./report-period";

/**
 * Scheduled publishing: a piece set to go live at a Pakistan date and time (no daylight saving, so
 * always UTC+5). Pure, so the editor, the server and the tests agree.
 */
export const SCHEDULE_RULES = {
  /** The earliest a piece can be scheduled, from now. Sooner than this, put it live instead. */
  minAheadMs: 5 * 60_000,
  /** Pieces go live when the scheduler runs, on the hour and half hour: only those times are offered, so a piece is never late. */
  stepMs: 30 * 60_000,
  /** The furthest ahead. */
  maxAheadDays: 365,
} as const;

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** A `datetime-local` value ("2026-12-20T10:00"), read as Pakistan time. Null if it is not a real date and time. */
export function parsePkDateTime(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const m = LOCAL.exec(value.trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  if (mo < 1 || mo > 12 || h > 23 || mi > 59) return null;
  const utc = Date.UTC(y, mo - 1, d, h, mi);
  const back = new Date(utc);
  if (back.getUTCDate() !== d || back.getUTCMonth() !== mo - 1) return null; // e.g. 31 February
  return new Date(utc - PK_OFFSET_MS);
}

/** The `datetime-local` value for an instant, in Pakistan time. */
export function pkDateTimeInput(instant: Date) {
  return new Date(instant.getTime() + PK_OFFSET_MS).toISOString().slice(0, 16);
}

/** "20 Dec 2026, 10:00 am" in Pakistan time. */
export function formatPkDateTime(instant: Date) {
  const pk = new Date(instant.getTime() + PK_OFFSET_MS);
  const month = pk.toLocaleString("en-GB", { month: "short", timeZone: "UTC" });
  const h = pk.getUTCHours();
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${pk.getUTCDate()} ${month} ${pk.getUTCFullYear()}, ${hour}:${String(pk.getUTCMinutes()).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

/** Why this go-live time cannot be used, or null if it can. */
export function scheduleError(at: Date | null, now = new Date()): string | null {
  if (!at) return "Choose the date and time it should go live.";
  if (at.getTime() < now.getTime() + SCHEDULE_RULES.minAheadMs) return "Choose a time at least 5 minutes from now, or put it live now instead.";
  // Pakistan is a whole number of hours from UTC, so the half hours are the same.
  if (at.getTime() % SCHEDULE_RULES.stepMs !== 0) return "Choose a time on the hour or half hour, such as 10:00 or 10:30.";
  if (at.getTime() > now.getTime() + SCHEDULE_RULES.maxAheadDays * 86_400_000) return "Choose a time within the next year.";
  return null;
}
