import { describe, expect, it } from "vitest";
import { createLimiter } from "./limiter";

describe("rate limiter", () => {
  it("allows the limit per window, then refuses until the window ends", () => {
    const l = createLimiter({ limit: 3, windowMs: 1000 });
    expect([1, 2, 3, 4].map(() => l.take("a", 0))).toEqual([true, true, true, false]);
    expect(l.take("b", 10)).toBe(true); // keys are separate
    expect(l.take("a", 999)).toBe(false);
    expect(l.take("a", 1000)).toBe(true); // new window
  });

  it("keeps memory bounded when flooded with new keys", () => {
    const l = createLimiter({ limit: 5, windowMs: 60_000, maxKeys: 100 });
    for (let i = 0; i < 10_000; i++) l.take(`k${i}`, i);
    expect(l.size).toBeLessThanOrEqual(100);
    // The newest keys are still counted.
    for (let i = 0; i < 5; i++) l.take("k9999", 10_000);
    expect(l.take("k9999", 10_000)).toBe(false);
  });
});
