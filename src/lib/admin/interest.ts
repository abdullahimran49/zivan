/**
 * "High views but low sales" (plan, sales dashboard: Products). Pure, so it is tested on its own.
 * A piece is flagged when enough visitors opened it to judge (INTEREST_RULES.minViewers) and fewer
 * than half as many of them ordered it as the shop's own average for the same period. Sorted by the
 * buyers it missed: how many more would have ordered at the average rate.
 */
export const INTEREST_RULES = {
  minViewers: 20,
  /** Flag below this share of the shop's average rate of viewers who order. */
  shareOfAverage: 0.5,
} as const;

type Row = { viewers: number; buyers: number };

export function viewedNotBought<T extends Row>(rows: T[]) {
  const viewers = rows.reduce((s, r) => s + r.viewers, 0);
  const buyers = rows.reduce((s, r) => s + r.buyers, 0);
  const average = viewers > 0 ? buyers / viewers : 0;
  // Nobody ordered anything yet: there is no average to fall short of.
  if (average === 0) return { averagePct: 0, rows: [] as (T & { expected: number; missed: number })[] };
  const flagged = rows
    .filter((r) => r.viewers >= INTEREST_RULES.minViewers && r.buyers / r.viewers < average * INTEREST_RULES.shareOfAverage)
    .map((r) => {
      const expected = Math.round(r.viewers * average);
      return { ...r, expected, missed: Math.max(0, expected - r.buyers) };
    })
    .sort((a, b) => b.missed - a.missed || b.viewers - a.viewers);
  return { averagePct: Math.round(average * 1000) / 10, rows: flagged };
}
