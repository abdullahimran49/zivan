import { revalidateTag } from "next/cache";
import { cancelUnconfirmed } from "@/lib/admin/orders";
import { CATALOG_TAG } from "@/lib/catalog";
import { isCronRequest, unauthorized } from "@/lib/cron-auth";

/**
 * Hourly: cancels orders nobody could confirm in time (staff tried to call; see ORDER_RULES) and
 * puts their pieces back. Scheduled in vercel.json; Vercel sends CRON_SECRET.
 */
export async function GET(request: Request) {
  if (!isCronRequest(request)) return unauthorized();
  const cancelled = await cancelUnconfirmed();
  if (cancelled > 0) revalidateTag(CATALOG_TAG, "max");
  return Response.json({ cancelled });
}
