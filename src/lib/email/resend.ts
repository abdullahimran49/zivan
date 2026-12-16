import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import nodemailer from "nodemailer";

/**
 * Sends one email, through SMTP when it is set up (SMTP_HOST, SMTP_USER, SMTP_PASSWORD: for example a
 * Gmail app password, for a demo with no domain of its own), otherwise through Resend's REST API.
 * Returns "skipped" when neither is configured (local development, previews), so callers can run
 * everywhere. With Resend, the idempotency key makes a retried cron run send nothing twice (Resend
 * keeps keys for 24 hours); SMTP has no such key. Times out rather than hanging a cron.
 */
export type Email = { to: string; subject: string; html: string; text: string; idempotencyKey: string; from?: string };
export type SendResult = "sent" | "skipped" | "failed";

/** SMTP settings, when all three are set. Gmail: smtp.gmail.com, the address, and an app password. */
export function smtpSettings() {
  const { SMTP_HOST: host, SMTP_USER: user, SMTP_PASSWORD: pass } = process.env;
  if (!host || !user || !pass) return null;
  const port = Number(process.env.SMTP_PORT) || 465;
  // SMTP servers send only as the signed-in address (Gmail rewrites anything else), so the sender is
  // SMTP_FROM ("ZIVAN <shop@gmail.com>") or that address, never the Resend senders.
  return { host, port, secure: port === 465, auth: { user, pass }, from: process.env.SMTP_FROM || user };
}

/** Whether emails can be sent: SMTP is set up, or Resend with a sender (`from` given or SUMMARY_FROM_EMAIL). */
export function emailConfigured(from = process.env.SUMMARY_FROM_EMAIL) {
  return Boolean(smtpSettings() || (process.env.RESEND_API_KEY && from));
}

/**
 * Where emails are written instead of sent: MAIL_OUTBOX_DIR when set (end-to-end tests), else
 * `.mail-outbox/` in local development when Resend is not configured. Never on Vercel production.
 */
export function mailOutboxDir(): string | null {
  if (process.env.VERCEL_ENV === "production") return null;
  if (process.env.MAIL_OUTBOX_DIR) return path.resolve(process.env.MAIL_OUTBOX_DIR);
  if (process.env.NODE_ENV === "development" && !process.env.RESEND_API_KEY && !smtpSettings()) return path.join(process.cwd(), ".mail-outbox");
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
  const smtp = smtpSettings();
  if (smtp) {
    try {
      const transport = nodemailer.createTransport({ host: smtp.host, port: smtp.port, secure: smtp.secure, auth: smtp.auth, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 10_000 });
      await transport.sendMail({ from: smtp.from, to: email.to, subject: email.subject, html: email.html, text: email.text });
      return "sent";
    } catch (error) {
      // The error's name and SMTP code only: messages can echo the address.
      const code = error && typeof error === "object" && "responseCode" in error ? ` ${String(error.responseCode)}` : "";
      console.error(`SMTP refused an email:${code}`, error instanceof Error ? error.name : "unknown error");
      return "failed";
    }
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
