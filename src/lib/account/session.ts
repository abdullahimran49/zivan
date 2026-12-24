import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { ACCOUNT_RULES } from "./rules";

/**
 * Shopper sessions. The cookie holds 32 random bytes; the database holds only their SHA-256, so a
 * copy of the database cannot sign anyone in. HttpOnly (no script reads it), SameSite=Lax, Secure
 * and __Host- in production (this host only, HTTPS only). Separate from staff sign-in entirely.
 */

const secure = process.env.NODE_ENV === "production";
export const SESSION_COOKIE = secure ? "__Host-zv_account" : "zv_account";
const DAY = 86_400_000;

/**
 * A readable hint (no secret in it) that this browser is signed in, so its scripts know to sync the
 * wishlist without asking the server on every page. The session cookie itself stays HttpOnly.
 */
export const SIGNED_IN_HINT = "zv_signed_in";

export const hashToken = (token: string) => createHash("sha256").update(token).digest("base64url");

const cookieOptions = (expires: Date) => ({ httpOnly: true, secure, sameSite: "lax" as const, path: "/", expires });

/** Starts a session for this account and sets its cookie. Only from a Server Action or Route Handler. */
export async function startSession(accountId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + ACCOUNT_RULES.sessionDays * DAY);
  await db.shopperSession.create({ data: { accountId, tokenHash: hashToken(token), expiresAt } });
  // A few old sessions are tidied on the way: expired ones for this account go.
  await db.shopperSession.deleteMany({ where: { accountId, expiresAt: { lt: new Date() } } });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, cookieOptions(expiresAt));
  jar.set(SIGNED_IN_HINT, "1", { ...cookieOptions(expiresAt), httpOnly: false });
}

export type ShopperAccount = { id: string; email: string; name: string | null; phone: string | null; sessionId: string; sessionExpiresAt: Date };

/**
 * The signed-in shopper, or null. Read once per request. Only reads: pages cannot set cookies, so
 * the expiry moves forward only in touchSession, where the cookie moves with it.
 */
export const getAccount = cache(async function getAccount(): Promise<ShopperAccount | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const session = await db.shopperSession.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { id: true, expiresAt: true, account: { select: { id: true, email: true, name: true, phone: true } } },
  });
  if (!session || session.expiresAt <= new Date()) return null;
  return { ...session.account, sessionId: session.id, sessionExpiresAt: session.expiresAt };
});

/** The signed-in shopper, or a redirect to sign in (coming back to `next` afterwards). */
export async function requireAccount(next: string): Promise<ShopperAccount> {
  const account = await getAccount();
  if (!account) redirect(`/account/sign-in?next=${encodeURIComponent(next)}`);
  return account;
}

/**
 * Slides the session while the shopper keeps coming back: at most once a day it moves the expiry
 * 30 days on, in the database and in both cookies together, so the browser never drops a session
 * the database still holds (or the reverse). The browser's wishlist sync calls this daily, and
 * account actions call it too. Only from a Server Action or Route Handler (they can set cookies).
 * A session signed out meanwhile is not set again: the update matches nothing.
 */
export async function touchSession(account: ShopperAccount, now = new Date()) {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return;
  const expiresAt = new Date(now.getTime() + ACCOUNT_RULES.sessionDays * DAY);
  const slid = await db.shopperSession.updateMany({
    where: { id: account.sessionId, tokenHash: hashToken(token), expiresAt: { gt: now }, lastSeenAt: { lt: new Date(now.getTime() - ACCOUNT_RULES.refreshHours * 3_600_000) } },
    data: { lastSeenAt: now, expiresAt },
  });
  if (slid.count === 0) return;
  jar.set(SESSION_COOKIE, token, cookieOptions(expiresAt));
  jar.set(SIGNED_IN_HINT, "1", { ...cookieOptions(expiresAt), httpOnly: false });
}

/** Ends this browser's session, or every session of the account. */
export async function endSession({ everywhere = false } = {}) {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    const session = await db.shopperSession.findUnique({ where: { tokenHash: hashToken(token) }, select: { accountId: true } });
    if (session && everywhere) await db.shopperSession.deleteMany({ where: { accountId: session.accountId } });
    else await db.shopperSession.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
  jar.delete({ name: SESSION_COOKIE, path: "/", secure, httpOnly: true, sameSite: "lax" });
  jar.delete({ name: SIGNED_IN_HINT, path: "/", secure, sameSite: "lax" });
}
