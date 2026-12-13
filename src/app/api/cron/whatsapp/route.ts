import { isCronRequest, unauthorized } from "@/lib/cron-auth";
import { sendPendingMessages } from "@/lib/whatsapp/messages";

/**
 * Every 10 minutes: sends WhatsApp messages that were saved with an order or a booking but not sent
 * (the send after the response is best-effort), and retries failures that can pass. Scheduled in
 * vercel.json; Vercel sends CRON_SECRET.
 */
export async function GET(request: Request) {
  if (!isCronRequest(request)) return unauthorized();
  return Response.json({ sent: await sendPendingMessages() });
}
