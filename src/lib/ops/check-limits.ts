import "server-only";
import { db } from "@/lib/db";
import { emailConfigured, sendEmail } from "@/lib/email/resend";
import { storedBytes } from "@/lib/media/storage";
import { sendOnce } from "@/lib/rate-limit";
import { limitWarnings, type Period, type Reading } from "./limits";

/** This month's compute and transfer from Neon's API. Null without NEON_API_KEY and NEON_PROJECT_ID. */
async function neonMonth(): Promise<{ readings: Reading[]; period: Period } | null> {
  const { NEON_API_KEY: key, NEON_PROJECT_ID: id } = process.env;
  if (!key || !id) return null;
  const response = await fetch(`https://console.neon.tech/api/v2/projects/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Neon answered ${response.status}`);
  const { project } = (await response.json()) as {
    project: { compute_time_seconds: number; data_transfer_bytes: number; consumption_period_start: string; consumption_period_end: string };
  };
  return {
    period: { start: new Date(project.consumption_period_start), end: new Date(project.consumption_period_end) },
    readings: [
      { id: "neon-compute", used: project.compute_time_seconds / 3600, monthly: true },
      { id: "neon-transfer", used: project.data_transfer_bytes, monthly: true },
    ],
  };
}

/**
 * Daily: measures what the free plans limit and emails LIMITS_ALERT_EMAIL (whoever looks after the
 * site) before one runs out: at most once a week for a warning, daily when urgent. An email that
 * failed does not count: the next run sends it. A service that
 * cannot be read is reported as a failure rather than taken as fine.
 */
export async function checkLimits(now = new Date()) {
  const failures: string[] = [];
  const attempt = async <T,>(name: string, read: () => Promise<T>) => {
    try {
      return await read();
    } catch (error) {
      console.error(`limits: ${name} could not be read:`, error instanceof Error ? error.message : "unknown error");
      failures.push(name);
      return null;
    }
  };
  const neon = await attempt("neon", neonMonth);
  const size = await attempt("database size", async () => Number((await db.$queryRaw<{ bytes: bigint }[]>`SELECT pg_database_size(current_database()) AS bytes`)[0].bytes));
  const files = await attempt("photo storage", storedBytes);

  const readings: Reading[] = [...(neon?.readings ?? [])];
  if (size !== null) readings.push({ id: "neon-storage", used: size, monthly: false });
  if (files !== null) readings.push({ id: "r2-storage", used: files, monthly: false });
  const warnings = limitWarnings(readings, neon?.period ?? null, now);

  const to = process.env.LIMITS_ALERT_EMAIL;
  let email: "sent" | "skipped" | "failed" | "already" | "busy" | "none" = "none";
  if (warnings.length > 0) {
    // Also in the logs, for a site with no alert address.
    console.warn(`limits: ${warnings.map((w) => w.text).join(" | ")}`);
    const level = warnings[0].level;
    const every = level === "urgent" ? 20 * 3_600_000 : 7 * 86_400_000;
    if (!to || !emailConfigured()) email = "skipped";
    else {
      const text = `${warnings.map((w) => `- ${w.text}`).join("\n")}\n\nWhat to do: docs/deploy.md, "Staying on the free plans".`;
      // Fixed wording and numbers only: nothing here comes from customers.
      const html = `<ul>${warnings.map((w) => `<li>${w.text}</li>`).join("")}</ul><p>What to do: docs/deploy.md, "Staying on the free plans".</p>`;
      const subject = level === "urgent" ? "Urgent: a free plan is about to run out" : "A free plan is filling up";
      const idempotencyKey = `limits/${now.toISOString().slice(0, 10)}/${level}`;
      email = await sendOnce("limits:email", `${level}:${warnings.map((w) => w.id).sort().join(",")}`, every, () => sendEmail({ to, subject, text, html, idempotencyKey }));
    }
  }
  return { readings, warnings: warnings.map((w) => ({ id: w.id, level: w.level })), email, failures };
}
