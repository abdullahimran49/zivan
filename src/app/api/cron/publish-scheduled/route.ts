import { revalidateTag } from "next/cache";
import { publishScheduled } from "@/lib/admin/products";
import { CATALOG_TAG } from "@/lib/catalog";
import { cronJob } from "@/lib/monitoring/cron";

/** Every 30 minutes: puts live the pieces scheduled for now or earlier. Called by the scheduler (scripts/scheduler). */
export const GET = cronJob("publish-scheduled", async () => {
  const moved = await publishScheduled();
  // New pieces must show at once (updateTag is for Server Actions; this is the Route Handler form).
  if (moved.length > 0) revalidateTag(CATALOG_TAG, { expire: 0 });
  return Response.json({ published: moved.length });
});
