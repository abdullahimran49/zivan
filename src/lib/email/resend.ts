import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Sends one email through Resend's REST API. Returns "skipped" when Resend is not configured (local
 * development, previews), so callers can run everywhere. The idempotency key makes a retried cron
 * run send nothing twice (Resend keeps keys for 24 hours). Times out rather than hanging a cron.
 */
export type Email = { to: string; subject: string; html: string; text: string; idempotencyKey: string; from?: string };
export type SendResult = "sent" | "skipped" | "failed";

export function emailConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.SUMMARY_FROM_EMAIL);
}

/**
 * Where emails are written instead of sent: MAIL_OUTBOX_DIR when set (end-to-end tests), else
 * `.mail-outbox/` in local development when Resend is not configured. Never on Vercel production.
 */
export function mailOutboxDir(): string | null {
  if (process.env.VERCEL_ENV === "production") return null;
  if (process.env.MAIL_OUTBOX_DIR) return path.resolve(process.env.MAIL_OUTBOX_DIR);
  if (process.env.NODE_ENV === "development" && !process.env.RESEND_API_KEY) return path.join(process.cwd(), ".mail-outbox");
  return null;
}

export async function sendEmail(email: Email): Promise<SendResult> {
  const outbox = mailOutboxDir();
  if (outbox) {
    await mkdir(outbox, { recursive: true });
    const safeTo = email.to.replace(/[^a-z0-9@._+-]/gi, "_");
    await writeFile(path.join(outbox, `${Date.now()}-${safeTo}.json`), JSON.stringify({ to: email.to, subject: email.subject, text: email.text, html: email.html }, null, 2));
    return "sent";
  }
  const key = process.env.RESEND_API_KEY;
  const from = email.from ?? process.env.SUMMARY_FROM_EMAIL;
  if (!key || !from) return "skipped";
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": email.idempotencyKey.slice(0, 256) },
      body: JSON.stringify({ from, to: [email.to], subject: email.subject, html: email.html, text: email.text }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    if (!response.ok) {
      // Status only: the body can echo the address, and logs are not the place for it.
      console.error(`Resend refused an email: HTTP ${response.status}`);
      return "failed";
    }
    return "sent";
  } catch (error) {
    console.error("Resend could not be reached:", error instanceof Error ? error.name : "unknown error");
    return "failed";
  }
}
