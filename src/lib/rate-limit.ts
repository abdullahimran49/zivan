import "server-only";
import { db } from "./db";

export type Limit = { limit: number; windowMs: number };

/**
 * Rate limits that hold across every server instance, counted in Postgres (one statement per hit).
 * Used where a limit protects something: guessing an order's mobile number on Track order, discount
 * and sign-in codes, claiming orders, reviews and exchange requests. High-volume, low-stakes limits
 * (search, wishlist, the visit log) stay in memory (`createLimiter`), where a missed hit costs nothing.
 *
 * Keys must never hold personal data: use `clientKey()` (a keyed hash of the address), an order
 * number, an order id or a checkout id.
 */
export async function takeLimit(bucket: string, key: string, { limit, windowMs }: Limit): Promise<boolean> {
  const id = `${bucket}:${key}`.slice(0, 200);
  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key", "count", "expiresAt")
    VALUES (${id}, 1, now() + make_interval(secs => ${windowMs / 1000}))
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."expiresAt" <= now() THEN 1 ELSE "RateLimit"."count" + 1 END,
      "expiresAt" = CASE WHEN "RateLimit"."expiresAt" <= now() THEN EXCLUDED."expiresAt" ELSE "RateLimit"."expiresAt" END
    RETURNING "count"`;
  return Number(rows[0]?.count ?? Infinity) <= limit;
}

/** Takes every limit (in order, stopping at the first that is used up). True only if all allow it. */
export async function takeLimits(...checks: [bucket: string, key: string, limit: Limit][]): Promise<boolean> {
  for (const [bucket, key, limit] of checks) if (!(await takeLimit(bucket, key, limit))) return false;
  return true;
}

/** Daily: deletes windows that have ended. */
export async function pruneRateLimits(now = new Date()) {
  const { count } = await db.rateLimit.deleteMany({ where: { expiresAt: { lt: now } } });
  return count;
}
