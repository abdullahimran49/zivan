import { connection } from "next/server";

/**
 * For the uptime monitor: 200 when the site's server code is running. It deliberately does not ask
 * the database: the free database sleeps when idle, and a check every few minutes would keep it awake
 * and use up its monthly hours (docs/deploy.md). A database that is down shows up as failed scheduled
 * jobs within 30 minutes (Sentry, and the scheduler's log). Says nothing else, so it is safe to leave public.
 */
export async function GET() {
  await connection();
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
