import { sendDailySummary } from "@/lib/admin/daily-summary";
import { cronJob } from "@/lib/monitoring/cron";

/**
 * 9 pm Pakistan time, and again at 9:30 for anyone the first run missed (16:00 and 16:30 UTC): emails Owners today's sales and what is waiting, and sends the same
 * on WhatsApp to SUMMARY_WHATSAPP_TO. Called by the scheduler (scripts/scheduler). Each channel
 * sends nothing until it is set up (Resend, WhatsApp keys).
 */
export const GET = cronJob("daily-summary", async () => {
  const result = await sendDailySummary();
  return Response.json(result, { status: result.failed > 0 || result.whatsapp.failed > 0 ? 502 : 200 });
});
