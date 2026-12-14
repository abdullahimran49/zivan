import { pruneEvents } from "@/lib/analytics/record";
import { isCronRequest, unauthorized } from "@/lib/cron-auth";
import { pruneRateLimits } from "@/lib/rate-limit";

/** Daily: deletes visit-log events older than the retention period (EVENT_RETENTION_DAYS) and ended rate-limit windows. */
export async function GET(request: Request) {
  if (!isCronRequest(request)) return unauthorized();
  return Response.json({ deleted: await pruneEvents(), rateLimits: await pruneRateLimits() });
}
