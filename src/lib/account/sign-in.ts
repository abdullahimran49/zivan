import "server-only";
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { emailConfigured, mailOutboxDir, sendEmail } from "@/lib/email/resend";
import { siteUrl as shopUrl } from "@/lib/seo";
import { ACCOUNT_RULES, safeNext } from "./rules";
import { hashToken, startSession } from "./session";

/**
 * Email sign-in for shoppers: one email carries a link and a 6-digit code (the link may open in a
 * different browser from the one the shopper started in; the code works anywhere). Both are single
 * use and short-lived. An account is made the first time an email address is proved, so the answer
 * never says whether an address already has one.
 */

const MINUTE = 60_000;

function secret() {
  const s = process.env.ACCOUNT_SECRET ?? process.env.BETTER_AUTH_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build") {
    throw new Error("BETTER_AUTH_SECRET (or ACCOUNT_SECRET) must be set to at least 32 random characters.");
  }
  return "development-only-shopper-code-secret-0123456789";
}

const codeHash = (signInId: string, code: string) => createHmac("sha256", secret()).update(`shopper-code:${signInId}:${code}`).digest("base64url");

/**
 * Where sign-in links point. Unlike the shop's `siteUrl` (src/lib/seo.ts), BETTER_AUTH_URL comes first:
 * the link must reach the server that issued the code (the end-to-end tests run on their own port).
 */
export function siteUrl() {
  return (process.env.BETTER_AUTH_URL ?? shopUrl()).replace(/\/$/, "");
}

/** Whether sign-in emails can go out here: SMTP or Resend is set up, or emails are written to an outbox. */
export function signInAvailable() {
  return Boolean(mailOutboxDir() || emailConfigured(process.env.ACCOUNT_FROM_EMAIL || process.env.SUMMARY_FROM_EMAIL));
}

export type StartResult = { ok: true } | { ok: false; reason: "limited" | "unavailable" | "failed" };

/** Emails a sign-in link and code to this (already normalised) address. */
export async function startSignIn(email: string, next: string, now = new Date()): Promise<StartResult> {
  if (!signInAvailable()) return { ok: false, reason: "unavailable" };
  // A second press (or a form sent twice) moments after the first: the email on its way will do.
  const justSent = await db.shopperSignIn.count({ where: { email, usedAt: null, createdAt: { gt: new Date(now.getTime() - 10_000) } } });
  if (justSent > 0) return { ok: true };
  const recent = await db.shopperSignIn.count({ where: { email, createdAt: { gt: new Date(now.getTime() - 60 * MINUTE) } } });
  if (recent >= ACCOUNT_RULES.emailsPerHour) return { ok: false, reason: "limited" };

  const token = randomBytes(32).toString("base64url");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const row = await db.shopperSignIn.create({
    data: { email, tokenHash: hashToken(token), codeHash: "pending", expiresAt: new Date(now.getTime() + ACCOUNT_RULES.signInMinutes * MINUTE) },
    select: { id: true },
  });
  await db.shopperSignIn.update({ where: { id: row.id }, data: { codeHash: codeHash(row.id, code) } });

  const link = `${siteUrl()}/account/verify?token=${token}${next !== "/account" ? `&next=${encodeURIComponent(next)}` : ""}`;
  const minutes = ACCOUNT_RULES.signInMinutes;
  const result = await sendEmail({
    to: email,
    from: process.env.ACCOUNT_FROM_EMAIL,
    subject: `Your ZIVAN sign-in code: ${code}`,
    idempotencyKey: `shopper-sign-in:${row.id}`,
    text: [
      `Your ZIVAN sign-in code is ${code}`,
      "",
      `Or sign in with this link: ${link}`,
      "",
      `The code and link work once, for ${minutes} minutes.`,
      "If you did not ask to sign in, you can ignore this email: nobody can sign in without it.",
    ].join("\n"),
    html: `<!doctype html><html><body style="margin:0;padding:32px 16px;background:#f7f4ef;font-family:Helvetica,Arial,sans-serif;color:#141414">
<table role="presentation" width="100%" style="max-width:480px;margin:0 auto;background:#ffffff;padding:32px">
<tr><td>
<p style="margin:0 0 8px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#5f5a52">ZIVAN</p>
<h1 style="margin:0 0 24px;font-size:22px;font-weight:normal">Your sign-in code</h1>
<p style="margin:0 0 24px;font-size:32px;letter-spacing:8px;font-weight:bold">${code}</p>
<p style="margin:0 0 24px;font-size:15px;line-height:1.5">Type it on the sign-in page, or use the button below.</p>
<p style="margin:0 0 24px"><a href="${link}" style="display:inline-block;background:#141414;color:#ffffff;text-decoration:none;padding:14px 28px;font-size:13px;letter-spacing:2px;text-transform:uppercase">Sign in to ZIVAN</a></p>
<p style="margin:0;font-size:13px;line-height:1.5;color:#5f5a52">The code and link work once, for ${minutes} minutes. If you did not ask to sign in, you can ignore this email: nobody can sign in without it.</p>
</td></tr></table></body></html>`,
  });
  if (result !== "sent") {
    await db.shopperSignIn.delete({ where: { id: row.id } });
    return { ok: false, reason: result === "skipped" ? "unavailable" : "failed" };
  }
  return { ok: true };
}

/** Marks every open sign-in for this email used, then signs the shopper in (making the account on first use). */
async function complete(email: string, signInId: string, now: Date) {
  // Only one request can use a sign-in: the update counts it.
  const used = await db.shopperSignIn.updateMany({ where: { id: signInId, usedAt: null }, data: { usedAt: now } });
  if (used.count !== 1) return null;
  await db.shopperSignIn.updateMany({ where: { email, usedAt: null }, data: { usedAt: now } });
  const account = await db.shopperAccount.upsert({ where: { email }, update: { lastSignInAt: now }, create: { email, lastSignInAt: now }, select: { id: true } });
  await startSession(account.id);
  return account.id;
}

export type VerifyResult = { ok: true; next: string } | { ok: false; error: string };
const EXPIRED = "This sign-in link has expired or was already used. Ask for a new one.";

/** The emailed link (confirmed with a button press, so mail scanners that open links do not use it). */
export async function verifyLink(token: string, next: unknown, now = new Date()): Promise<VerifyResult> {
  if (!/^[\w-]{40,50}$/.test(token)) return { ok: false, error: EXPIRED };
  const row = await db.shopperSignIn.findUnique({ where: { tokenHash: hashToken(token) }, select: { id: true, email: true, expiresAt: true, usedAt: true } });
  if (!row || row.usedAt || row.expiresAt <= now) return { ok: false, error: EXPIRED };
  return (await complete(row.email, row.id, now)) ? { ok: true, next: safeNext(next) } : { ok: false, error: EXPIRED };
}

/**
 * The 6-digit code from an email, typed on the sign-in page. Any of the address's emails that are
 * still open works (people ask twice, then open the first). Five wrong codes, counted on the
 * newest email, end them all until a new one is sent.
 */
export async function verifyCode(email: string, code: string, next: unknown, now = new Date()): Promise<VerifyResult> {
  const open = await db.shopperSignIn.findMany({
    where: { email, usedAt: null, expiresAt: { gt: now } },
    orderBy: { createdAt: "desc" },
    take: ACCOUNT_RULES.emailsPerHour,
    select: { id: true, codeHash: true, attempts: true },
  });
  const newest = open[0];
  if (!newest) return { ok: false, error: "That code has expired. Ask for a new one." };
  if (newest.attempts >= ACCOUNT_RULES.codeAttempts) return { ok: false, error: "Too many wrong codes. Ask for a new one." };
  const match = open.find((row) => {
    const expected = Buffer.from(row.codeHash);
    const given = Buffer.from(codeHash(row.id, code));
    return expected.length === given.length && timingSafeEqual(expected, given);
  });
  if (!match) {
    // Counted in the database, so tries spread over servers still add up.
    const counted = await db.shopperSignIn.updateMany({ where: { id: newest.id, attempts: { lt: ACCOUNT_RULES.codeAttempts } }, data: { attempts: { increment: 1 } } });
    const left = ACCOUNT_RULES.codeAttempts - newest.attempts - 1;
    if (counted.count === 0 || left <= 0) return { ok: false, error: "Too many wrong codes. Ask for a new one." };
    return { ok: false, error: `That code is not right. ${left} ${left === 1 ? "try" : "tries"} left.` };
  }
  return (await complete(email, match.id, now)) ? { ok: true, next: safeNext(next) } : { ok: false, error: "That code has expired. Ask for a new one." };
}
