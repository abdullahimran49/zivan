import { sendDailySummary } from "@/lib/admin/daily-summary";
import { cronJob } from "@/lib/monitoring/cron";

/**
 * 9 pm Pakistan time (16:00 UTC): emails Owners today's sales and what is waiting. Scheduled in
 * vercel.json; Vercel sends CRON_SECRET. Sends nothing until Resend is configured.
 */
export const GET = cronJob("daily-summary", async () => {
  const result = await sendDailySummary();
  return Response.json(result, { status: result.failed > 0 ? 502 : 200 });
});
