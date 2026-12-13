import { revalidateTag } from "next/cache";
import { publishScheduled } from "@/lib/admin/products";
import { CATALOG_TAG } from "@/lib/catalog";
import { isCronRequest, unauthorized } from "@/lib/cron-auth";

/** Every 5 minutes: puts live the pieces scheduled for now or earlier. Scheduled in vercel.json. */
export async function GET(request: Request) {
  if (!isCronRequest(request)) return unauthorized();
  const moved = await publishScheduled();
  // New pieces must show at once (updateTag is for Server Actions; this is the Route Handler form).
  if (moved.length > 0) revalidateTag(CATALOG_TAG, { expire: 0 });
  return Response.json({ published: moved.length });
}
