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
  const { project } = (await response.json()) as { project?: Record<string, unknown> };
  // A field that is missing or renamed must fail loudly: read as nothing, it would look like a safe month.
  const number = (field: string) => {
    const value = project?.[field];
    if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`Neon's answer has no ${field}`);
    return value;
  };
  const date = (field: string) => {
    const value = new Date(String(project?.[field]));
    if (Number.isNaN(value.getTime())) throw new Error(`Neon's answer has no ${field}`);
    return value;
  };
  return {
    period: { start: date("consumption_period_start"), end: date("consumption_period_end") },
    readings: [
      { id: "neon-compute", used: number("compute_time_seconds") / 3600, monthly: true },
      { id: "neon-transfer", used: number("data_transfer_bytes"), monthly: true },
    ],
  };
}

/**
 * The size of every database on the branch the shop uses. Neon's free 1 GB is enforced on each branch,
 * counting all its databases; a full preview branch does not stop this one (neon.com/docs/introduction/plans,
 * "Storage", December 2026). Neon's API has no such figure on the free plan: `synthetic_storage_size` is
 * deprecated and always 0.
 */
async function branchBytes() {
  const [row] = await db.$queryRaw<{ bytes: bigint | null }[]>`
    SELECT sum(pg_database_size(oid))::bigint AS bytes FROM pg_database WHERE has_database_privilege(oid, 'CONNECT')`;
  if (row?.bytes == null) throw new Error("no size");
  return Number(row.bytes);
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
  const size = await attempt("database size", branchBytes);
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
    if (!to) email = "skipped";
    // Someone asked to be warned and cannot be: a failure, not a quiet day.
    else if (!emailConfigured()) email = "failed";
    else {
      const text = `${warnings.map((w) => `- ${w.text}`).join("\n")}\n\nWhat to do: docs/deploy.md, "Staying on the free plans".`;
      // Fixed wording and numbers only: nothing here comes from customers.
      const html = `<ul>${warnings.map((w) => `<li>${w.text}</li>`).join("")}</ul><p>What to do: docs/deploy.md, "Staying on the free plans".</p>`;
      const subject = level === "urgent" ? "Urgent: a free plan is about to run out" : "A free plan is filling up";
      const about = warnings.map((w) => w.id).sort().join(",");
      const idempotencyKey = `limits/${now.toISOString().slice(0, 10)}/${level}/${about}`;
      email = await sendOnce("limits:email", `${level}:${about}`, every, () => sendEmail({ to, subject, text, html, idempotencyKey }));
    }
  }
  return { readings, warnings: warnings.map((w) => ({ id: w.id, level: w.level })), email, failures };
}
