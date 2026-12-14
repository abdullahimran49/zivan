import { sendDailySummary } from "@/lib/admin/daily-summary";
import { isCronRequest, unauthorized } from "@/lib/cron-auth";

/**
 * 9 pm Pakistan time (16:00 UTC): emails Owners today's sales and what is waiting. Scheduled in
 * vercel.json; Vercel sends CRON_SECRET. Sends nothing until Resend is configured.
 */
export async function GET(request: Request) {
  if (!isCronRequest(request)) return unauthorized();
  const result = await sendDailySummary();
  return Response.json(result, { status: result.failed > 0 ? 502 : 200 });
}
