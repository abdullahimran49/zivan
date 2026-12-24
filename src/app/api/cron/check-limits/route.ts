import { checkLimits } from "@/lib/ops/check-limits";
import { cronJob } from "@/lib/monitoring/cron";

/**
 * 9 am Pakistan time (04:00 UTC): warns by email before a free plan (Neon, R2) runs out. Called by the
 * scheduler (scripts/scheduler).
 */
export const GET = cronJob("check-limits", async () => {
  const result = await checkLimits();
  return Response.json(result, { status: result.failures.length > 0 || result.email === "failed" ? 502 : 200 });
});
