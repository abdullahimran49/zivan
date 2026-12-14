import { revalidateTag } from "next/cache";
import { CATALOG_TAG } from "@/lib/catalog";
import { releaseExpiredHolds } from "@/lib/orders";
import { cronJob } from "@/lib/monitoring/cron";

/**
 * Returns stock held by abandoned checkouts. Checkouts also release expired holds themselves;
 * this keeps stock accurate on quiet days. Scheduled in vercel.json; Vercel sends CRON_SECRET.
 */
export const GET = cronJob("release-holds", async () => {
  const released = await releaseExpiredHolds();
  // Released stock is available again: let listings catch up (served stale, refreshed in the background).
  if (released > 0) revalidateTag(CATALOG_TAG, "max");
  return Response.json({ released });
});
