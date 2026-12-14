import "server-only";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { EVENT_RETENTION_DAYS, eventTypes, isVisitorId, VISITOR_COOKIE, type EventType, type Source } from "./events";

export type EventRow = { visitorId: string; type: EventType; path?: string | null; productId?: string | null; orderId?: string | null; source?: Source | null; device?: "mobile" | "desktop" | null };

export async function recordEvent(e: EventRow) {
  await db.event.create({
    data: { sessionId: e.visitorId, type: e.type, path: e.path ?? null, productId: e.productId ?? null, orderId: e.orderId ?? null, source: e.source ?? null, device: e.device ?? null },
  });
}

/**
 * Logs a placed order against the shopper's visitor id, if they have one (no cookie means they
 * opted out or blocked it: nothing is logged). Never throws: an order must not fail over analytics.
 */
export async function recordOrderPlaced(orderId: string) {
  try {
    const visitorId = (await cookies()).get(VISITOR_COOKIE)?.value;
    if (isVisitorId(visitorId)) await recordEvent({ visitorId, type: "order_placed", orderId });
  } catch (error) {
    console.error("Could not log order_placed:", error instanceof Error ? error.name : "unknown error");
  }
}

/** Deletes events past the retention period. Uses the (type, createdAt) index. */
export async function pruneEvents(now = new Date()) {
  const cutoff = new Date(now.getTime() - EVENT_RETENTION_DAYS * 86_400_000);
  const { count } = await db.event.deleteMany({ where: { type: { in: [...eventTypes] }, createdAt: { lt: cutoff } } });
  return count;
}
