import { connection } from "next/server";
import { db } from "@/lib/db";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * For the uptime monitor (every minute, with the home page and checkout): 200 when the site can
 * reach its database, 503 when it cannot. Says nothing else, so it is safe to leave public.
 */
export async function GET() {
  await connection();
  try {
    await db.$queryRaw`SELECT 1`;
    return Response.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    console.error("health check: database unreachable", error);
    return Response.json({ ok: false }, { status: 503, headers: NO_STORE });
  }
}
