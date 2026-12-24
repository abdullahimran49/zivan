import { sendPendingMessages } from "@/lib/whatsapp/messages";
import { cronJob } from "@/lib/monitoring/cron";

/**
 * Every 30 minutes: sends WhatsApp messages that were saved with an order or a booking but not sent
 * (the send after the response is best-effort), and retries failures that can pass. Called by the
 * scheduler (scripts/scheduler).
 */
export const GET = cronJob("whatsapp", async () => {
  return Response.json({ sent: await sendPendingMessages() });
});
