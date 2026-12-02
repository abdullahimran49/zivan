import { timingSafeEqual } from "node:crypto";
import { releaseExpiredHolds } from "@/lib/orders";

/**
 * Returns stock held by abandoned checkouts. Checkouts also release expired holds themselves;
 * this keeps stock accurate on quiet days. Scheduled in vercel.json; Vercel sends CRON_SECRET.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret ?? ""}`);
  if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const released = await releaseExpiredHolds();
  return Response.json({ released });
}
