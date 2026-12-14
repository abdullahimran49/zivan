import type { ClientEventType } from "@/lib/analytics/events";

let last = { key: "", at: 0 };

/**
 * Sends one event to the shop's own visit log. Fire and forget: never throws, never delays the
 * page, survives navigation (keepalive). Nothing is sent when the browser asks not to be tracked.
 */
export function track(type: ClientEventType, extra: { productId?: string; entry?: boolean; referrer?: string | null; utmSource?: string | null } = {}) {
  if (typeof window === "undefined") return;
  // The same event twice within a second (a double render, a double tap) is logged once.
  const key = `${type}|${window.location.pathname}|${extra.productId ?? ""}`;
  const now = Date.now();
  if (key === last.key && now - last.at < 1000) return;
  last = { key, at: now };
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  if (nav.globalPrivacyControl || nav.doNotTrack === "1") return;
  try {
    void fetch("/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, path: window.location.pathname, ...extra }),
      keepalive: true,
      credentials: "same-origin",
    }).catch(() => {});
  } catch {
    // Analytics must never break the shop.
  }
}
