import { sendDueReminders } from "@/lib/abandoned-cart";
import { cronJob } from "@/lib/monitoring/cron";

/**
 * Every 30 minutes: sends the WhatsApp reminder to shoppers who asked for one at checkout and left
 * it an hour to a day ago (src/lib/abandoned-cart.ts). Called by the scheduler (scripts/scheduler).
 */
export const GET = cronJob("abandoned-checkouts", async () => {
  const tally = await sendDueReminders();
  return Response.json(tally, { status: tally.failed > 0 ? 502 : 200 });
});
