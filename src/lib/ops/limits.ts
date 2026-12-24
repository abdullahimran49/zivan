/**
 * The free plans' monthly limits, and when to warn that one is running out. Pure, so it can be tested
 * without the services. Neon stops the database when its compute or transfer runs out (checkout stops
 * with it), so the warning must come while there is still time to upgrade. Prices and limits read on
 * the providers' pages in December 2026; check them again if a plan changes.
 */
export type Reading = {
  id: "neon-compute" | "neon-transfer" | "neon-storage" | "r2-storage";
  used: number;
  /** Uses up over the month and starts again; storage only grows. */
  monthly: boolean;
};

const GB = 1_000_000_000;

export const FREE_LIMITS: Record<Reading["id"], { name: string; limit: number; unit: string; per: number; atLimit: string }> = {
  "neon-compute": { name: "Database compute hours (Neon)", limit: 100, unit: "hours", per: 1, atLimit: "The database switches off until the next month, and checkout stops. Upgrade the project to Neon Launch before then." },
  "neon-transfer": { name: "Database transfer (Neon)", limit: 5 * GB, unit: "GB", per: GB, atLimit: "The database switches off until the next month, and checkout stops. Upgrade the project to Neon Launch before then." },
  "neon-storage": { name: "Database size (Neon)", limit: 1 * GB, unit: "GB", per: GB, atLimit: "New orders can no longer be saved. Upgrade the project to Neon Launch before then." },
  "r2-storage": { name: "Photos and videos (Cloudflare R2)", limit: 10 * GB, unit: "GB", per: GB, atLimit: "Nothing stops: Cloudflare charges about $0.02 a month for each extra GB." },
};

export const WARN_AT = 0.6;
export const URGENT_AT = 0.85;
/** A forecast from the first days of a month is a guess: wait until this share of it has passed. */
const FORECAST_FROM = 0.15;

export type Period = { start: Date; end: Date };
export type Warning = { id: Reading["id"]; level: "warn" | "urgent"; share: number; runsOut: Date | null; text: string };

/** The readings worth a warning, most urgent first. `runsOut`: when a monthly limit ends at this pace, if before the month does. */
export function limitWarnings(readings: Reading[], period: Period | null, now: Date): Warning[] {
  const warnings: Warning[] = [];
  for (const { id, used, monthly } of readings) {
    const { name, limit, unit, per, atLimit } = FREE_LIMITS[id];
    const share = used / limit;
    let runsOut: Date | null = null;
    if (monthly && period && used > 0) {
      const passed = now.getTime() - period.start.getTime();
      const length = period.end.getTime() - period.start.getTime();
      if (passed > length * FORECAST_FROM) {
        const at = new Date(period.start.getTime() + passed / share);
        if (at < period.end) runsOut = at;
      }
    }
    // Compute used late in a month at a safe pace is normal: only storage, or a pace that runs out, warns early.
    const early = monthly ? runsOut !== null : share >= WARN_AT;
    if (share < URGENT_AT && !early) continue;
    const soon = runsOut !== null && runsOut.getTime() - now.getTime() < 5 * 86_400_000;
    const level = share >= URGENT_AT || soon ? "urgent" : "warn";
    const amount = (n: number) => (n / per).toFixed(n / per < 10 ? 1 : 0);
    const forecast = runsOut ? ` At this pace it runs out on ${runsOut.toISOString().slice(0, 10)}.` : "";
    warnings.push({ id, level, share, runsOut, text: `${name}: ${amount(used)} of ${amount(limit)} ${unit} used (${Math.round(share * 100)}%).${forecast} ${atLimit}` });
  }
  return warnings.sort((a, b) => (a.level === b.level ? b.share - a.share : a.level === "urgent" ? -1 : 1));
}
