/**
 * Track order: the order number as customers type it ("ZV-10042", "zv 10042", "#10042", "10042").
 * Null when it is not a plausible order number, so nothing odd reaches the database.
 */
export function parseOrderNumber(input: unknown): number | null {
  if (typeof input !== "string") return null;
  const v = input.trim().replace(/^#/, "").replace(/^zv[\s-]*/i, "");
  if (!/^\d{1,9}$/.test(v)) return null;
  const n = Number(v);
  return n >= 1 && n <= 2_000_000_000 ? n : null;
}

export const TRACK_LIMITS = {
  /** Tries per visitor address. */
  perClient: { limit: 10, windowMs: 15 * 60_000 },
  /** Tries on one order number, from anywhere: stops guessing a known order's phone. */
  perOrder: { limit: 5, windowMs: 15 * 60_000 },
} as const;

/** One answer for every mismatch: it never tells whether the order number exists. */
export const TRACK_NOT_FOUND = "We could not find an order with that number and mobile number. Check both and try again.";
