import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { ABANDON_RULES, firstNameOf, REMINDER_TEMPLATE, reminderValues, reminderWindow } from "./abandoned-rules";
import { cleanLines, priceLines, type PricedLine } from "./orders";
import { absoluteUrl } from "./seo";
import { sendNamedTemplate } from "./whatsapp/cloud";

/**
 * Abandoned-bag reminders: saving the checkout of a shopper who asked for one, sending one
 * WhatsApp reminder an hour later with a link that refills their bag (on any device), and
 * forgetting it all after a week. Rules and wording: abandoned-rules.ts.
 */

const DAY = 24 * 3_600_000;

/** Saves (or updates) a checkout for a reminder. Only called while the shopper's opt-in box is ticked. */
export async function rememberCheckout(input: { cartId: string; phone: string; name: string; lines: unknown }) {
  const lines = cleanLines(input.lines);
  if (lines.length === 0) return forgetCheckout(input.cartId);
  const data = { phone: input.phone, firstName: firstNameOf(input.name), lines, consentAt: new Date() };
  // A checkout already reminded or turned into an order keeps that state: it is never reminded twice.
  await db.abandonedCheckout.upsert({ where: { cartId: input.cartId }, create: { cartId: input.cartId, ...data }, update: data });
}

/** The box was unticked: nothing is kept that has not been sent yet. */
export async function forgetCheckout(cartId: string) {
  await db.abandonedCheckout.deleteMany({ where: { cartId, status: "PENDING" } });
}

/** The shopper ordered: no reminder for this checkout. */
export async function markCheckoutConverted(cartId: string) {
  await db.abandonedCheckout.updateMany({ where: { cartId, status: { in: ["PENDING", "SENDING"] } }, data: { status: "CONVERTED" } });
}

const secret = () => {
  const value = process.env.ORDER_LINK_SECRET;
  if (!value || value.length < 32) throw new Error("ORDER_LINK_SECRET must be set to at least 32 characters");
  return value;
};

/** The signed part of a reminder's link: /bag/restore/<token>. Opens only that checkout's pieces. */
export function restoreToken(id: string) {
  return `${id}.${createHmac("sha256", secret()).update(`restore:${id}`).digest("base64url")}`;
}

export function verifyRestoreToken(token: string) {
  if (token.length > 120 || !/^[\w-]+\.[\w-]+$/.test(token)) return null;
  const id = token.slice(0, token.lastIndexOf("."));
  const expected = Buffer.from(restoreToken(id));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given) ? id : null;
}

/** The pieces behind a reminder link, at today's prices, live ones only; null for a bad or expired link. */
export async function piecesForRestore(token: string): Promise<PricedLine[] | null> {
  const id = verifyRestoreToken(token);
  if (!id) return null;
  const row = await db.abandonedCheckout.findUnique({ where: { id }, select: { lines: true } });
  return row ? priceLines(cleanLines(row.lines)) : null;
}

export type ReminderTally = { due: number; sent: number; skipped: number; failed: number };

/**
 * Sends the reminders that are due (abandoned an hour to a day ago). Each is claimed with a
 * conditional update first, so two runs at once never send one twice. Skips (and closes) checkouts
 * whose shopper has ordered since, numbers with cash on delivery switched off, and numbers already
 * reminded this week.
 */
export async function sendDueReminders(now = new Date()): Promise<ReminderTally> {
  const { newest, oldest } = reminderWindow(now);
  const due = await db.abandonedCheckout.findMany({
    where: { status: "PENDING", updatedAt: { gte: oldest, lte: newest }, attempts: { lt: ABANDON_RULES.maxAttempts } },
    orderBy: { updatedAt: "asc" },
    take: 50,
  });
  const tally: ReminderTally = { due: due.length, sent: 0, skipped: 0, failed: 0 };

  for (const row of due) {
    const [ordered, blocked, recent] = await Promise.all([
      db.order.count({ where: { OR: [{ checkoutKey: row.cartId }, { shipPhone: row.phone, createdAt: { gte: row.createdAt } }] } }),
      db.customer.count({ where: { phone: row.phone, codBlocked: true } }),
      db.abandonedCheckout.count({ where: { phone: row.phone, remindedAt: { gte: new Date(now.getTime() - ABANDON_RULES.perPhoneDays * DAY) } } }),
    ]);
    // Another run may have sent this one since it was read, and `recent` then counts that very reminder:
    // only a checkout still waiting is closed here, so the record of what was sent stays.
    const stillWaiting = { id: row.id, status: "PENDING" };
    if (ordered > 0) {
      await db.abandonedCheckout.updateMany({ where: stillWaiting, data: { status: "CONVERTED" } });
      tally.skipped++;
      continue;
    }
    if (blocked > 0 || recent > 0) {
      await db.abandonedCheckout.updateMany({ where: stillWaiting, data: { status: "FAILED" } });
      tally.skipped++;
      continue;
    }
    const claimed = await db.abandonedCheckout.updateMany({ where: stillWaiting, data: { status: "SENDING" } });
    if (claimed.count === 0) continue;

    const pieces = await priceLines(cleanLines(row.lines));
    if (pieces.length === 0) {
      // Nothing in the bag is for sale any more: nothing to come back for.
      await db.abandonedCheckout.update({ where: { id: row.id }, data: { status: "FAILED" } });
      tally.skipped++;
      continue;
    }
    const link = absoluteUrl(`/bag/restore/${restoreToken(row.id)}`);
    const result = await sendNamedTemplate(row.phone, process.env.WHATSAPP_TEMPLATE_BAG_REMINDER || REMINDER_TEMPLATE, reminderValues(row.firstName, pieces.map((p) => p.name), link), "bag-reminder");
    if (result.ok) {
      await db.abandonedCheckout.update({ where: { id: row.id }, data: { status: "REMINDED", remindedAt: now } });
      tally.sent++;
    } else if ("skipped" in result && result.skipped) {
      // WhatsApp is not set up on this site: put it back and stop for this run.
      await db.$executeRaw`UPDATE "AbandonedCheckout" SET "status" = 'PENDING' WHERE "id" = ${row.id}`;
      tally.skipped++;
      break;
    } else {
      const attempts = row.attempts + 1;
      const final = result.final || attempts >= ABANDON_RULES.maxAttempts;
      // The last change time decides when a reminder is due: keep it, so a retry stays in the window.
      await db.$executeRaw`UPDATE "AbandonedCheckout" SET "status" = ${final ? "FAILED" : "PENDING"}, "attempts" = ${attempts} WHERE "id" = ${row.id}`;
      tally.failed++;
      console.error("Bag reminder not sent", result.error);
    }
  }
  return tally;
}

/** Daily: deletes saved checkouts a week after they last changed, whatever became of them. */
export async function pruneAbandonedCheckouts(now = new Date()) {
  return (await db.abandonedCheckout.deleteMany({ where: { updatedAt: { lt: new Date(now.getTime() - ABANDON_RULES.keepDays * DAY) } } })).count;
}
