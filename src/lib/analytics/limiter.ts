/**
 * Fixed-window rate limiter held in memory. Each server instance keeps its own counts, so this caps
 * bursts from one visitor or address rather than giving an exact global limit; that is enough for a
 * visit log, where a lost event costs nothing. The key table is bounded, so a flood of new keys
 * cannot grow memory without limit (when full, expired windows are cleared, then the oldest keys).
 */
export function createLimiter({ limit, windowMs, maxKeys = 10_000 }: { limit: number; windowMs: number; maxKeys?: number }) {
  const windows = new Map<string, { start: number; count: number }>();
  return {
    /** True if this hit is allowed. */
    take(key: string, now = Date.now()) {
      const w = windows.get(key);
      if (w && now - w.start < windowMs) {
        w.count += 1;
        return w.count <= limit;
      }
      if (!w && windows.size >= maxKeys) {
        for (const [k, v] of windows) if (now - v.start >= windowMs) windows.delete(k);
        while (windows.size >= maxKeys) windows.delete(windows.keys().next().value!);
      }
      windows.delete(key); // re-insert so iteration order stays oldest-first
      windows.set(key, { start: now, count: 1 });
      return limit >= 1;
    },
    get size() {
      return windows.size;
    },
  };
}
