import { revalidateTag } from "next/cache";
import { cancelUnconfirmed } from "@/lib/admin/orders";
import { CATALOG_TAG } from "@/lib/catalog";
import { cronJob } from "@/lib/monitoring/cron";

/**
 * Hourly: cancels orders nobody could confirm in time (staff tried to call; see ORDER_RULES) and
 * puts their pieces back. Scheduled in vercel.json; Vercel sends CRON_SECRET.
 */
export const GET = cronJob("orders", async () => {
  const cancelled = await cancelUnconfirmed();
  if (cancelled > 0) revalidateTag(CATALOG_TAG, "max");
  return Response.json({ cancelled });
});
