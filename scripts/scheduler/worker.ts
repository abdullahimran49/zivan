import schedule from "./schedule.json";

/**
 * The shop's scheduler: a small Cloudflare Worker (free plan) that calls the scheduled jobs under
 * /api/cron on time. Vercel's free plan runs jobs only once a day, so the jobs are not in vercel.json.
 *
 * On the hour and half hour it runs everything due, one after another. Every 5 minutes in between it
 * opens /api/health, which keeps the shop's server warm (no slow first visit) without waking the database.
 * Running them together matters: the free database sleeps after 5 idle minutes and has a monthly
 * allowance of awake hours, so jobs spread across the hour would use it up (docs/deploy.md).
 *
 * The times are in schedule.json (UTC, shared with the shop's Sentry monitors). Set up and deploy:
 * docs/deploy.md, "Scheduler".
 */

/** A little longer than a job may run on Vercel (300 seconds), so a slow job is never cut off here. */
const TIMEOUT_MS = 310_000;

export type Env = {
  /** The shop's address, e.g. https://zivan.pk (wrangler.jsonc). */
  SITE_URL: string;
  /** The same value as on Vercel (npx wrangler secret put CRON_SECRET). */
  CRON_SECRET: string;
};

/** Whether one field of a schedule ("*", "*" + "/30", "16") covers a value. */
function covers(field: string, value: number) {
  if (field === "*") return true;
  const step = /^\*\/(\d+)$/.exec(field);
  return step ? value % Number(step[1]) === 0 : Number(field) === value;
}

/** The jobs due at a moment (UTC). Only minutes and hours are read: every job runs daily or more often. */
export function dueJobs(at: Date, jobs: Record<string, string> = schedule) {
  return Object.keys(jobs).filter((slug) => {
    const [minute, hour] = jobs[slug].split(" ");
    return covers(minute, at.getUTCMinutes()) && covers(hour, at.getUTCHours());
  });
}

/**
 * Runs the jobs one by one and returns the ones that failed. A failed job is tried once more, since the
 * daily ones have no later run to catch up. So every job must be safe to run twice: it checks the state
 * of what it changes, and claims a message before sending it (sendOnce, or the message's own row). The
 * daily jobs that send something also run again half an hour later, for a run that died mid-send. A job
 * that timed out is not tried again here: it may still be running.
 */
export async function runJobs(slugs: string[], env: Env, fetcher: typeof fetch = fetch) {
  const site = new URL(env.SITE_URL);
  // The secret must never travel unencrypted.
  if (site.protocol !== "https:") throw new Error("SITE_URL must start with https://");
  if (!env.CRON_SECRET) throw new Error("CRON_SECRET is not set");

  const failed: string[] = [];
  for (const slug of slugs) {
    let problem = "";
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        // A redirect would mean SITE_URL is not the shop's real address: treat it as a failure.
        const response = await fetcher(new URL(`/api/cron/${slug}`, site), {
          headers: { authorization: `Bearer ${env.CRON_SECRET}` },
          redirect: "manual",
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        await response.body?.cancel();
        problem = response.ok ? "" : `answered ${response.status}`;
      } catch (error) {
        problem = error instanceof Error ? error.name : "failed";
      }
      if (!problem || problem === "TimeoutError") break;
    }
    if (problem) failed.push(`${slug} (${problem})`);
  }
  return failed;
}

/** Opens the health check, so the shop's server stays warm. Throws when the shop does not answer. */
async function keepWarm(env: Env) {
  const response = await fetch(new URL("/api/health", env.SITE_URL), { redirect: "manual", signal: AbortSignal.timeout(30_000) });
  await response.body?.cancel();
  if (!response.ok) throw new Error(`The shop answered ${response.status}`);
}

const worker = {
  async scheduled(event: { scheduledTime: number }, env: Env) {
    const due = dueJobs(new Date(event.scheduledTime));
    if (due.length === 0) return keepWarm(env);
    const failed = await runJobs(due, env);
    // Shows the run as failed in Cloudflare (Workers, zivan-scheduler, Logs).
    if (failed.length > 0) throw new Error(`Jobs failed: ${failed.join(", ")}`);
  },
};

export default worker;
