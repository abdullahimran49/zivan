import "server-only";
import { courierLabel } from "../admin/order-flow";
import { cancelByCustomer, confirmByCustomer } from "../admin/orders";
import { db } from "../db";
import { sendTemplate } from "./cloud";
import { replyIntent, samePhone, statusMovesOn, templateValues, type ButtonReply, type MessageKind, type StatusUpdate } from "./templates";

/**
 * Order messages on WhatsApp, as a durable outbox: each message is saved (QUEUED) in the same
 * transaction as the order or the booking, sent straight after the response, and sent again by the
 * WhatsApp cron job if that did not happen or failed for a reason that can pass. Meta's webhooks
 * then report delivery and read receipts, and the customer's Confirm or Cancel tap.
 */

/** Tries per message before it is left for staff (the order page shows it failed). */
export const MAX_ATTEMPTS = 4;
/**
 * The cron job leaves messages this young to the send that follows the response. Longer than deliverSoon
 * can take (three tries of up to 10 seconds, plus its waits), so the two never send the same message.
 */
export const GRACE_MS = 3 * 60_000;
/** Older than this, a confirmation is no use: staff will have called. */
const GIVE_UP_MS = 24 * 3_600_000;

/** Whether the order still needs this message: a confirmation while it waits, tracking while it travels. */
const stillWanted = (kind: MessageKind, status: string) => (kind === "CONFIRM" ? status === "NEW" : status === "BOOKED" || status === "IN_TRANSIT");

/**
 * Sends one queued (or failed) message. Claims it first with a conditional update, so the send after
 * the response and the cron job never both send it. Returns the message's new status.
 */
export async function deliverMessage(orderId: string, kind: MessageKind) {
  const row = await db.whatsAppMessage.findUnique({ where: { orderId_kind: { orderId, kind } } });
  if (!row || (row.status !== "QUEUED" && row.status !== "FAILED") || row.attempts >= MAX_ATTEMPTS) return row?.status ?? null;
  const claimed = await db.whatsAppMessage.updateMany({ where: { id: row.id, attempts: row.attempts, status: row.status }, data: { attempts: { increment: 1 } } });
  if (claimed.count !== 1) return null; // someone else is sending it

  const order = await db.order.findUnique({
    where: { id: orderId },
    select: {
      number: true,
      status: true,
      shipName: true,
      shipPhone: true,
      shipCity: true,
      totalMinor: true,
      advanceMinor: true,
      items: { select: { name: true, quantity: true }, orderBy: { id: "asc" } },
      shipments: { orderBy: { createdAt: "desc" }, take: 1, select: { courier: true, trackingNumber: true } },
    },
  });
  const skip = (error: string) => db.whatsAppMessage.update({ where: { id: row.id }, data: { status: "SKIPPED", error } }).then(() => "SKIPPED" as const);
  if (!order) return null;
  if (!order.shipPhone) return skip("No number to send to (erased at the customer's request)");
  if (!stillWanted(kind, order.status)) return skip("Not sent: the order had moved on");

  const shipment = order.shipments[0];
  const values = templateValues(kind, { ...order, courier: shipment ? courierLabel(shipment.courier) : null, trackingNumber: shipment?.trackingNumber });
  const result = await sendTemplate(order.shipPhone, kind, values);
  if (result.ok) {
    await db.whatsAppMessage.update({ where: { id: row.id }, data: { status: "SENT", waMessageId: result.id, sentAt: new Date(), error: null } });
    return "SENT" as const;
  }
  if (result.skipped) return skip("WhatsApp is not set up yet: use the one-tap messages below");
  await db.whatsAppMessage.update({
    where: { id: row.id },
    // A failure that cannot pass (not on WhatsApp, template not approved) is not tried again.
    data: { status: "FAILED", error: result.error, ...(result.final ? { attempts: MAX_ATTEMPTS } : {}) },
  });
  return "FAILED" as const;
}

/** Waits between the first tries. One of MAX_ATTEMPTS is left for the cron job, for a longer outage. */
export const QUICK_RETRY_MS = [4_000, 20_000];

/**
 * For the send that follows the response: tries again within seconds when WhatsApp fails in a way that
 * can pass, so the customer does not wait for the cron job (every 30 minutes).
 */
export async function deliverSoon(orderId: string, kind: MessageKind, waits: readonly number[] = QUICK_RETRY_MS) {
  let status = await deliverMessage(orderId, kind);
  for (const wait of waits) {
    if (status !== "FAILED") break;
    const row = await db.whatsAppMessage.findUnique({ where: { orderId_kind: { orderId, kind } }, select: { attempts: true } });
    if (!row || row.attempts >= MAX_ATTEMPTS) break; // failed for good
    await new Promise((resolve) => setTimeout(resolve, wait));
    status = await deliverMessage(orderId, kind);
  }
  return status;
}

/** For the cron job: sends messages left queued, and retries failures that can pass. Returns how many were sent. */
export async function sendPendingMessages(now = new Date()) {
  const due = await db.whatsAppMessage.findMany({
    where: {
      status: { in: ["QUEUED", "FAILED"] },
      attempts: { lt: MAX_ATTEMPTS },
      createdAt: { lt: new Date(now.getTime() - GRACE_MS), gt: new Date(now.getTime() - GIVE_UP_MS) },
    },
    orderBy: { createdAt: "asc" },
    take: 50,
    select: { orderId: true, kind: true },
  });
  let sent = 0;
  for (const m of due) if ((await deliverMessage(m.orderId, m.kind)) === "SENT") sent++;
  return sent;
}

/** Staff "Send again": a failed or skipped message gets a fresh set of tries. */
export async function resendMessage(orderId: string, kind: MessageKind) {
  const reset = await db.whatsAppMessage.updateMany({ where: { orderId, kind, status: { in: ["FAILED", "SKIPPED"] } }, data: { status: "QUEUED", attempts: 0, error: null } });
  if (reset.count === 0) return null;
  return deliverMessage(orderId, kind);
}

/** Delivery and read receipts from Meta. Statuses only move forward; unknown message ids are ignored. */
export async function applyStatuses(updates: StatusUpdate[]) {
  for (const u of updates) {
    const row = await db.whatsAppMessage.findUnique({ where: { waMessageId: u.id }, select: { id: true, status: true } });
    if (!row || !statusMovesOn(row.status, u.status)) continue;
    await db.whatsAppMessage.updateMany({ where: { id: row.id, status: row.status }, data: { status: u.status, ...(u.status === "FAILED" ? { error: u.error ?? "WhatsApp could not deliver it" } : {}) } });
  }
}

/**
 * A Confirm or Cancel tap on an order confirmation. Only counts when it is on a confirmation this
 * shop sent and comes from the number the order is for. Returns whether stock went back to the shop.
 */
export async function applyReply(reply: ButtonReply): Promise<{ stockChanged: boolean }> {
  const intent = replyIntent(reply.text);
  const row = await db.whatsAppMessage.findUnique({ where: { waMessageId: reply.contextId }, select: { id: true, kind: true, orderId: true, order: { select: { shipPhone: true } } } });
  if (!intent || !row || row.kind !== "CONFIRM" || !samePhone(row.order.shipPhone, reply.from)) return { stockChanged: false };
  await db.whatsAppMessage.update({ where: { id: row.id }, data: { reply: reply.text.slice(0, 40), repliedAt: new Date() } });
  if (intent === "confirm") {
    await confirmByCustomer(row.orderId);
    return { stockChanged: false };
  }
  return { stockChanged: (await cancelByCustomer(row.orderId)).stockChanged };
}
