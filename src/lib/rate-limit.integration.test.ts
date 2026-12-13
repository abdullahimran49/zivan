import { randomBytes } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { pruneRateLimits, takeLimit, takeLimits } from "./rate-limit";

const run = randomBytes(4).toString("hex");
const bucket = `it-${run}`;

afterAll(async () => {
  await db.rateLimit.deleteMany({ where: { key: { startsWith: `${bucket}` } } });
  await db.$disconnect();
});

describe("database rate limits", () => {
  it("allows up to the limit, then refuses within the window", async () => {
    const limit = { limit: 3, windowMs: 60_000 };
    const results = [];
    for (let i = 0; i < 5; i++) results.push(await takeLimit(bucket, "a", limit));
    expect(results).toEqual([true, true, true, false, false]);
    expect(await takeLimit(bucket, "b", limit)).toBe(true); // other keys are separate
  });

  it("counts concurrent hits exactly (no lost updates)", async () => {
    const limit = { limit: 10, windowMs: 60_000 };
    const results = await Promise.all(Array.from({ length: 25 }, () => takeLimit(bucket, "burst", limit)));
    expect(results.filter(Boolean)).toHaveLength(10);
  });

  it("starts a new window once the old one has ended", async () => {
    const limit = { limit: 1, windowMs: 60_000 };
    expect(await takeLimit(bucket, "w", limit)).toBe(true);
    expect(await takeLimit(bucket, "w", limit)).toBe(false);
    await db.rateLimit.update({ where: { key: `${bucket}:w` }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await takeLimit(bucket, "w", limit)).toBe(true);
  });

  it("stops at the first limit that is used up", async () => {
    const one = { limit: 1, windowMs: 60_000 };
    expect(await takeLimits([bucket, "x", one], [bucket, "y", one])).toBe(true);
    expect(await takeLimits([bucket, "x", one], [bucket, "z", one])).toBe(false);
    expect(await db.rateLimit.findUnique({ where: { key: `${bucket}:z` } })).toBeNull();
  });

  it("prunes ended windows only", async () => {
    await db.rateLimit.create({ data: { key: `${bucket}:old`, count: 1, expiresAt: new Date(Date.now() - 60_000) } });
    await pruneRateLimits();
    expect(await db.rateLimit.findUnique({ where: { key: `${bucket}:old` } })).toBeNull();
    expect(await db.rateLimit.findUnique({ where: { key: `${bucket}:a` } })).not.toBeNull();
  });
});
