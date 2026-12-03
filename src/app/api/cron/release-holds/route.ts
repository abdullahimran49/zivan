import { revalidateTag } from "next/cache";
import { CATALOG_TAG } from "@/lib/catalog";
import { isCronRequest, unauthorized } from "@/lib/cron-auth";
import { releaseExpiredHolds } from "@/lib/orders";

/**
 * Returns stock held by abandoned checkouts. Checkouts also release expired holds themselves;
 * this keeps stock accurate on quiet days. Scheduled in vercel.json; Vercel sends CRON_SECRET.
 */
export async function GET(request: Request) {
  if (!isCronRequest(request)) return unauthorized();
  const released = await releaseExpiredHolds();
  // Released stock is available again: let listings catch up (served stale, refreshed in the background).
  if (released > 0) revalidateTag(CATALOG_TAG, "max");
  return Response.json({ released });
}
