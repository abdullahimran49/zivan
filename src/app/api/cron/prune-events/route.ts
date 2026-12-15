import { pruneAbandonedCheckouts } from "@/lib/abandoned-cart";
import { pruneEvents } from "@/lib/analytics/record";
import { pruneRateLimits } from "@/lib/rate-limit";
import { cronJob } from "@/lib/monitoring/cron";

/** Daily: deletes visit-log events older than the retention period (EVENT_RETENTION_DAYS), ended rate-limit windows and week-old saved checkouts. */
export const GET = cronJob("prune-events", async () => {
  return Response.json({ deleted: await pruneEvents(), rateLimits: await pruneRateLimits(), abandonedCheckouts: await pruneAbandonedCheckouts() });
});
