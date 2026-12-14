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

export type ShopperAccount = { id: string; email: string; name: string | null; phone: string | null; sessionId: string; sessionExpiresAt: Date; slid: boolean };

/** The signed-in shopper, or null. Read once per request. */
export const getAccount = cache(async function getAccount(): Promise<ShopperAccount | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const session = await db.shopperSession.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { id: true, expiresAt: true, lastSeenAt: true, account: { select: { id: true, email: true, name: true, phone: true } } },
  });
  if (!session || session.expiresAt <= new Date()) return null;
  // Slide the expiry while the shopper keeps coming back (at most one write a day).
  let expiresAt = session.expiresAt;
  let slid = false;
  if (Date.now() - session.lastSeenAt.getTime() > ACCOUNT_RULES.refreshHours * 3_600_000) {
    expiresAt = new Date(Date.now() + ACCOUNT_RULES.sessionDays * DAY);
    slid = (await db.shopperSession.updateMany({ where: { id: session.id }, data: { lastSeenAt: new Date(), expiresAt } })).count === 1;
  }
  return { ...session.account, sessionId: session.id, sessionExpiresAt: expiresAt, slid };
});

/** The signed-in shopper, or a redirect to sign in (coming back to `next` afterwards). */
export async function requireAccount(next: string): Promise<ShopperAccount> {
  const account = await getAccount();
  if (!account) redirect(`/account/sign-in?next=${encodeURIComponent(next)}`);
  return account;
}

/**
 * Re-sends the cookies with the session's new expiry when it slid (at most daily), so an active
 * shopper's browser keeps them as long as the database does. Only if the session still exists: a
 * request that started before signing out must not set the cookies again after it.
 * Only from a Server Action or Route Handler.
 */
export async function refreshSessionCookie(account: ShopperAccount) {
  if (!account.slid) return;
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return;
  if ((await db.shopperSession.count({ where: { id: account.sessionId } })) === 0) return;
  jar.set(SESSION_COOKIE, token, cookieOptions(account.sessionExpiresAt));
  jar.set(SIGNED_IN_HINT, "1", { ...cookieOptions(account.sessionExpiresAt), httpOnly: false });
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
