import { randomBytes } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { pruneRateLimits, sendOnce, takeLimit, takeLimits } from "./rate-limit";

const run = randomBytes(4).toString("hex");
const bucket = `it-${run}`;

afterAll(async () => {
  await db.rateLimit.deleteMany({ where: { key: { startsWith: `${bucket}` } } });
  await db.$disconnect();
});

describe("sending once", () => {
  const DAY = 86_400_000;

  it("does not repeat what was sent, and keeps it for the whole time asked", async () => {
    const send = vi.fn(async () => "sent" as const);
    expect(await sendOnce(bucket, "once", DAY, send)).toBe("sent");
    expect(await sendOnce(bucket, "once", DAY, send)).toBe("already");
    expect(send).toHaveBeenCalledTimes(1);
    const row = await db.rateLimit.findUniqueOrThrow({ where: { key: `${bucket}:once` } });
    expect(row.expiresAt.getTime() - Date.now()).toBeGreaterThan(DAY - 60_000);
  });

  it("lets a failed, skipped or crashed send be tried again at once", async () => {
    expect(await sendOnce(bucket, "retry", DAY, async () => "failed")).toBe("failed");
    expect(await sendOnce(bucket, "retry", DAY, async () => "skipped")).toBe("skipped");
    await expect(sendOnce(bucket, "retry", DAY, async () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    expect(await sendOnce(bucket, "retry", DAY, async () => "sent")).toBe("sent");
  });

  it("sends once when several runs ask at the same moment", async () => {
    // The send finishes only once the other four have their answer, however slow the database is.
    let answered = 0;
    let finish = () => {};
    const others = new Promise<void>((resolve) => (finish = resolve));
    const send = vi.fn(async () => {
      await others;
      return "sent" as const;
    });
    const results = await Promise.all(
      Array.from({ length: 5 }, async () => {
        const result = await sendOnce(bucket, "race", DAY, send);
        if (++answered === 4) finish();
        return result;
      }),
    );
    expect(send).toHaveBeenCalledTimes(1);
    // "busy", not "already": at that moment nobody knows whether it will be sent.
    expect(results.sort()).toEqual(["busy", "busy", "busy", "busy", "sent"]);
    expect(await sendOnce(bucket, "race", DAY, send)).toBe("already");
  });

  it("sends what a run that died had claimed, once its claim has ended", async () => {
    const id = `${bucket}:dead`;
    void sendOnce(bucket, "dead", DAY, () => new Promise<never>(() => {})); // never finishes
    await vi.waitFor(async () => expect(await db.rateLimit.count({ where: { key: id } })).toBe(1));
    expect(await sendOnce(bucket, "dead", DAY, async () => "sent")).toBe("busy");
    await db.rateLimit.update({ where: { key: id }, data: { expiresAt: new Date(Date.now() - 1000) } }); // ten minutes later
    expect(await sendOnce(bucket, "dead", DAY, async () => "sent")).toBe("sent");
    expect(await sendOnce(bucket, "dead", DAY, async () => "sent")).toBe("already");
  });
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
