import "server-only";

/**
 * Sends one email through Resend's REST API. Returns "skipped" when Resend is not configured (local
 * development, previews), so callers can run everywhere. The idempotency key makes a retried cron
 * run send nothing twice (Resend keeps keys for 24 hours). Times out rather than hanging a cron.
 */
export type Email = { to: string; subject: string; html: string; text: string; idempotencyKey: string };
export type SendResult = "sent" | "skipped" | "failed";

export function emailConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.SUMMARY_FROM_EMAIL);
}

export async function sendEmail(email: Email): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.SUMMARY_FROM_EMAIL;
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
