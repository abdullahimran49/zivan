import * as Sentry from "@sentry/nextjs";
import vercel from "../../../vercel.json";
import { isCronRequest, unauthorized } from "@/lib/cron-auth";

/** The scheduled jobs, by slug (the folder under src/app/api/cron), with the schedule from vercel.json. */
export const CRON_SCHEDULES: Record<string, string> = Object.fromEntries(
  vercel.crons.map((c) => [c.path.replace("/api/cron/", ""), c.schedule]),
);

/**
 * How Sentry watches a job: a check-in at the start and the end of every run, so a run that fails,
 * runs too long or never starts (Vercel skipped it, the deployment is broken) raises an alert. Jobs
 * that run every few minutes alert after two misses in a row, so one slow run does not page anyone.
 */
export function monitorConfig(schedule: string) {
  const frequent = schedule.startsWith("*/");
  return {
    schedule: { type: "crontab" as const, value: schedule },
    timezone: "UTC",
    checkinMargin: frequent ? 5 : 15,
    maxRuntime: 5,
    failureIssueThreshold: frequent ? 2 : 1,
    recoveryThreshold: 1,
  };
}

class JobFailed extends Error {
  constructor(readonly response: Response) {
    super(`Scheduled job answered ${response.status}`);
  }
}

/**
 * A scheduled job's GET handler: refuses anyone without CRON_SECRET, runs the job inside a Sentry
 * check-in, and waits for Sentry to receive it before the function stops. A job that throws or
 * answers 5xx counts as failed. Without a DSN it simply runs the job.
 */
export function cronJob(slug: string, job: () => Promise<Response>) {
  const schedule = CRON_SCHEDULES[slug];
  if (!schedule) throw new Error(`No schedule for cron job "${slug}" in vercel.json`);
  return async function GET(request: Request) {
    if (!isCronRequest(request)) return unauthorized();
    try {
      return await Sentry.withMonitor(
        slug,
        async () => {
          const response = await job();
          if (response.status >= 500) throw new JobFailed(response);
          return response;
        },
        monitorConfig(schedule),
      );
    } catch (error) {
      if (error instanceof JobFailed) return error.response;
      Sentry.captureException(error);
      console.error(`cron ${slug} failed`, error);
      return Response.json({ error: "failed" }, { status: 500 });
    } finally {
      await Sentry.flush(2000);
    }
  };
}
