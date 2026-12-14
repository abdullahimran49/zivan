import { sendPendingMessages } from "@/lib/whatsapp/messages";
import { cronJob } from "@/lib/monitoring/cron";

/**
 * Every 10 minutes: sends WhatsApp messages that were saved with an order or a booking but not sent
 * (the send after the response is best-effort), and retries failures that can pass. Scheduled in
 * vercel.json; Vercel sends CRON_SECRET.
 */
export const GET = cronJob("whatsapp", async () => {
  return Response.json({ sent: await sendPendingMessages() });
});
