import { timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import { cancelUnconfirmed } from "@/lib/admin/orders";
import { CATALOG_TAG } from "@/lib/catalog";

/**
 * Hourly: cancels orders nobody could confirm in time (staff tried to call; see ORDER_RULES) and
 * puts their pieces back. Scheduled in vercel.json; Vercel sends CRON_SECRET.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret ?? ""}`);
  if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const cancelled = await cancelUnconfirmed();
  if (cancelled > 0) revalidateTag(CATALOG_TAG, "max");
  return Response.json({ cancelled });
}
