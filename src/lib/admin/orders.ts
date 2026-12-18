import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { ADVANCE_PROVIDER } from "@/lib/orders";
import { normalisePkMobile } from "@/lib/pakistan";
import { audit } from "@/lib/staff/audit";
import { can } from "@/lib/staff/roles";
import { queueMessage } from "@/lib/whatsapp/queue";
import type { Staff } from "@/lib/staff/session";
import { canOpen, checkStepInput, ORDER_RULES, queues, queuesFor, statusLabels, steps, type OrderAction, type OrderStatus, type Queue } from "./order-flow";

/**
 * Staff work on orders. Every change locks the order row, checks the step is still allowed from the
 * status it is in now (two staff can have the same order open), and writes the status history and
 * the audit entry in the same transaction. Cancelled and returned orders put their pieces back.
 */

type Tx = Prisma.TransactionClient;
const TX = { maxWait: 10_000, timeout: 20_000 };

export class OrderError extends Error {}

export type StepInput = { reason?: string; refused?: boolean; courier?: string; trackingNumber?: string; reference?: string; note?: string };

/** Locks the order for the rest of the transaction and returns its current status. */
async function lockOrder(tx: Tx, orderId: string) {
  const rows = await tx.$queryRaw<{ status: OrderStatus; customerId: string }[]>`
    SELECT status, "customerId" FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
  if (!rows[0]) throw new OrderError("This order no longer exists.");
  return rows[0];
}

/** Puts every piece of the order back in stock. Pieces whose size was deleted since are skipped. */
async function restock(tx: Tx, orderId: string) {
  const items = await tx.orderItem.findMany({ where: { orderId, variantId: { not: null } }, select: { variantId: true, quantity: true } });
  for (const item of items) await tx.variant.updateMany({ where: { id: item.variantId! }, data: { stock: { increment: item.quantity } } });
  return items.length > 0;
}

/** Records a refused parcel; the second refusal switches cash on delivery off for that number. */
async function recordRefusal(tx: Tx, customerId: string) {
  await tx.$executeRaw`
    UPDATE "Customer" SET "refusalCount" = "refusalCount" + 1,
      "codBlocked" = "codBlocked" OR "refusalCount" + 1 >= ${ORDER_RULES.refusalsToBlock}
    WHERE id = ${customerId}`;
}

/** Closes an order (cancel or return) inside a transaction that has already locked it. */
async function close(tx: Tx, orderId: string, to: "CANCELLED" | "RETURNED_TO_ORIGIN", reason: string) {
  await tx.order.update({ where: { id: orderId }, data: { status: to, closedReason: reason } });
  await tx.payment.updateMany({ where: { orderId, status: "PENDING" }, data: { status: "FAILED" } });
  return restock(tx, orderId);
}

/**
 * Moves an order one step. Returns whether stock changed, so the caller refreshes the shop.
 * Throws OrderError with a message for staff when the step is not allowed or the input is wrong.
 */
export async function moveOrder(staff: Staff, orderId: string, action: OrderAction, input: StepInput = {}) {
  const step = steps[action];
  if (!can(staff.role, step.permission)) throw new OrderError("Your role cannot do this. Ask an Owner or Manager.");
  const problem = checkStepInput(action, input);
  if (problem) throw new OrderError(problem);

  return db.$transaction(async (tx) => {
    const { status: from, customerId } = await lockOrder(tx, orderId);
    if (!step.from.includes(from)) {
      throw new OrderError(`This order is now "${statusLabels[from]}", so this step no longer applies. The page has the latest.`);
    }
    const reason = input.reason?.trim().slice(0, 200);
    const note = [reason, input.note?.trim().slice(0, 500)].filter(Boolean).join(". ") || null;
    let stockChanged = false;
    const now = new Date();

    switch (action) {
      case "confirm": {
        const advance = await tx.payment.findFirst({ where: { orderId, provider: ADVANCE_PROVIDER, status: "PENDING" }, select: { id: true } });
        if (advance) throw new OrderError("This order is waiting for its advance. Mark the advance received, or waive it, before confirming.");
        await tx.order.update({ where: { id: orderId }, data: { status: step.to, confirmedVia: "call" } });
        break;
      }
      case "cancel":
        stockChanged = await close(tx, orderId, "CANCELLED", reason!);
        break;
      case "return":
        stockChanged = await close(tx, orderId, "RETURNED_TO_ORIGIN", reason!);
        await tx.order.update({ where: { id: orderId }, data: { refused: Boolean(input.refused) } });
        await tx.shipment.updateMany({ where: { orderId, returnedAt: null }, data: { returnedAt: now } });
        if (input.refused) await recordRefusal(tx, customerId);
        break;
      case "book": {
        const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { totalMinor: true, advanceMinor: true } });
        await tx.order.update({ where: { id: orderId }, data: { status: step.to } });
        await tx.shipment.create({
          data: {
            orderId,
            courier: input.courier!,
            trackingNumber: input.trackingNumber!.trim().toUpperCase(),
            codAmountMinor: order.totalMinor - order.advanceMinor,
            bookedAt: now,
          },
        });
        // Courier and tracking number to the customer on WhatsApp, sent once the booking is saved.
        await queueMessage(tx, orderId, "SHIPPED");
        break;
      }
      case "deliver":
        await tx.order.update({ where: { id: orderId }, data: { status: step.to } });
        await tx.shipment.updateMany({ where: { orderId, returnedAt: null, deliveredAt: null }, data: { deliveredAt: now } });
        break;
      case "cash": {
        const reference = input.reference?.trim() || null;
        await tx.order.update({ where: { id: orderId }, data: { status: step.to } });
        await tx.payment.updateMany({ where: { orderId, status: "PENDING" }, data: { status: "PAID", reference } });
        await tx.shipment.updateMany({ where: { orderId, remittedAt: null, returnedAt: null }, data: { remittedAt: now, remittanceRef: reference } });
        break;
      }
      default:
        await tx.order.update({ where: { id: orderId }, data: { status: step.to } });
    }

    await tx.orderStatusChange.create({ data: { orderId, from, to: step.to, actor: staff.id, note } });
    await audit(tx, { staffId: staff.id, action: `order.${action}`, entity: "Order", entityId: orderId, before: { status: from }, after: { status: step.to, note, refused: input.refused || undefined } });
    return { stockChanged };
  }, TX);
}

/**
 * The customer tapped Confirm on the WhatsApp confirmation. Confirms an order still waiting, unless
 * its advance is due (staff confirm it once the advance arrives). Returns what happened.
 */
export async function confirmByCustomer(orderId: string): Promise<"confirmed" | "advance-due" | "not-waiting"> {
  return db.$transaction(async (tx) => {
    const { status } = await lockOrder(tx, orderId);
    if (status !== "NEW") return "not-waiting";
    const advance = await tx.payment.findFirst({ where: { orderId, provider: ADVANCE_PROVIDER, status: "PENDING" }, select: { id: true } });
    if (advance) return "advance-due";
    await tx.order.update({ where: { id: orderId }, data: { status: "CONFIRMED", confirmedVia: "whatsapp" } });
    await tx.orderStatusChange.create({ data: { orderId, from: "NEW", to: "CONFIRMED", actor: "customer", note: "Confirmed on WhatsApp" } });
    return "confirmed";
  }, TX);
}

/**
 * The customer tapped Cancel on the WhatsApp confirmation. Only an order still waiting for
 * confirmation is cancelled; a confirmed one is left for staff, who see the tap on the order page.
 * Returns whether stock went back (the shop then refreshes its listings).
 */
export async function cancelByCustomer(orderId: string): Promise<{ cancelled: boolean; stockChanged: boolean }> {
  return db.$transaction(async (tx) => {
    const { status } = await lockOrder(tx, orderId);
    if (status !== "NEW") return { cancelled: false, stockChanged: false };
    const stockChanged = await close(tx, orderId, "CANCELLED", "Customer cancelled");
    await tx.orderStatusChange.create({ data: { orderId, from: "NEW", to: "CANCELLED", actor: "customer", note: "Cancelled on WhatsApp" } });
    return { cancelled: true, stockChanged };
  }, TX);
}

/**
 * The advance delivery fee arrived (bank transfer or wallet). Only while the order waits for
 * confirmation; the reference is the transfer's id or the last digits staff can match.
 */
export async function recordAdvance(staff: Staff, orderId: string, reference: string) {
  if (!can(staff.role, "orders.manage")) throw new OrderError("Your role cannot do this.");
  const ref = reference.trim().slice(0, 80);
  if (!ref) throw new OrderError("Enter the transfer's reference, so the payment can be found again.");
  return db.$transaction(async (tx) => {
    const { status } = await lockOrder(tx, orderId);
    if (status !== "NEW") throw new OrderError("The advance can only be recorded while the order waits for confirmation.");
    const done = await tx.payment.updateMany({ where: { orderId, provider: ADVANCE_PROVIDER, status: "PENDING" }, data: { status: "PAID", reference: ref } });
    if (done.count !== 1) throw new OrderError("This order has no advance waiting.");
    await tx.orderNote.create({ data: { orderId, staffId: staff.id, body: `Advance received (reference ${ref})` } });
    await audit(tx, { staffId: staff.id, action: "order.advancePaid", entity: "Order", entityId: orderId, after: { reference: ref } });
  }, TX);
}

/**
 * Whether a cancelled order still owes the customer their advance: it was received, and the order was
 * cancelled before dispatch. A parcel that came back keeps its advance (that is what the advance is
 * for: the courier's fee on a refusal).
 */
export const advanceToRefund = (order: { status: string }, advance: { status: string } | null | undefined) =>
  order.status === "CANCELLED" && advance?.status === "PAID";

/**
 * The advance of a cancelled order went back to the customer. Needs the refund's reference (the
 * transfer id) so it can be found again; recorded with an audit entry.
 */
export async function refundAdvance(staff: Staff, orderId: string, reference: string) {
  if (!can(staff.role, "orders.manage")) throw new OrderError("Your role cannot do this.");
  const ref = reference.trim().slice(0, 80);
  if (!ref) throw new OrderError("Enter the refund's reference, so it can be found again.");
  return db.$transaction(async (tx) => {
    const { status } = await lockOrder(tx, orderId);
    if (status !== "CANCELLED") throw new OrderError("Only a cancelled order's advance is refunded. A returned parcel keeps its advance.");
    const advance = await tx.payment.findFirst({ where: { orderId, provider: ADVANCE_PROVIDER, status: "PAID" } });
    if (!advance) throw new OrderError("This order has no received advance to refund.");
    await tx.payment.update({ where: { id: advance.id }, data: { status: "REFUNDED", reference: `${advance.reference ?? ""} / refund ${ref}`.replace(/^ \/ /, "refund ").slice(0, 190) } });
    await tx.orderNote.create({ data: { orderId, staffId: staff.id, body: `Advance refunded (reference ${ref})` } });
    await audit(tx, { staffId: staff.id, action: "order.advanceRefunded", entity: "Order", entityId: orderId, before: { status: "PAID" }, after: { status: "REFUNDED", amountMinor: advance.amountMinor, reference: ref } });
  }, TX);
}

/**
 * Drops the advance: the rider collects the whole total instead. For a customer staff trust after a
 * call, or one who cannot transfer. Needs a reason, kept on the order.
 */
export async function waiveAdvance(staff: Staff, orderId: string, reason: string) {
  if (!can(staff.role, "orders.manage")) throw new OrderError("Your role cannot do this.");
  const why = reason.trim().slice(0, 200);
  if (!why) throw new OrderError("Say why the advance is waived.");
  return db.$transaction(async (tx) => {
    const { status } = await lockOrder(tx, orderId);
    if (status !== "NEW") throw new OrderError("The advance can only be waived while the order waits for confirmation.");
    const advance = await tx.payment.findFirst({ where: { orderId, provider: ADVANCE_PROVIDER, status: "PENDING" } });
    if (!advance) throw new OrderError("This order has no advance waiting.");
    const order = await tx.order.update({ where: { id: orderId }, data: { advanceMinor: 0 }, select: { totalMinor: true } });
    await tx.payment.delete({ where: { id: advance.id } });
    await tx.payment.updateMany({ where: { orderId, method: "COD", status: "PENDING" }, data: { amountMinor: order.totalMinor } });
    await tx.orderNote.create({ data: { orderId, staffId: staff.id, body: `Advance waived: ${why}` } });
    await audit(tx, { staffId: staff.id, action: "order.advanceWaived", entity: "Order", entityId: orderId, before: { advanceMinor: advance.amountMinor }, after: { advanceMinor: 0, reason: why } });
  }, TX);
}

/** Logs a confirmation call that did not reach the customer. Only for orders still waiting. */
export async function logMissedCall(staff: Staff, orderId: string, note?: string) {
  if (!can(staff.role, "orders.manage")) throw new OrderError("Your role cannot do this.");
  return db.$transaction(async (tx) => {
    const { status } = await lockOrder(tx, orderId);
    if (status !== "NEW") throw new OrderError("This order is no longer waiting for confirmation.");
    const order = await tx.order.update({ where: { id: orderId }, data: { callAttempts: { increment: 1 }, lastCallAt: new Date() }, select: { callAttempts: true } });
    const body = `Called, no answer (attempt ${order.callAttempts})${note?.trim() ? `. ${note.trim().slice(0, 500)}` : ""}`;
    await tx.orderNote.create({ data: { orderId, staffId: staff.id, body } });
    await audit(tx, { staffId: staff.id, action: "order.call", entity: "Order", entityId: orderId, after: { callAttempts: order.callAttempts } });
  }, TX);
}

export async function addOrderNote(staff: Staff, orderId: string, body: string) {
  const text = body.trim();
  if (!text) throw new OrderError("Write a note first.");
  if (text.length > 1000) throw new OrderError("Keep notes under 1,000 characters.");
  const order = await db.order.findUnique({ where: { id: orderId }, select: { status: true } });
  if (!order || !canOpen(staff.role, order.status)) throw new OrderError("This order is not available to you.");
  await db.orderNote.create({ data: { orderId, staffId: staff.id, body: text } });
}

/** Switches cash on delivery back on (or off) for a customer. Owners and Managers only. */
export async function setCodBlocked(staff: Staff, customerId: string, blocked: boolean) {
  if (!can(staff.role, "orders.manage")) throw new OrderError("Your role cannot do this.");
  await db.$transaction(async (tx) => {
    // Locked first, so an erasure running at the same moment is either finished (and seen) or waits.
    const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Customer" WHERE id = ${customerId} FOR UPDATE`;
    if (!locked) throw new OrderError("This customer no longer exists.");
    const found = await tx.customer.findUniqueOrThrow({ where: { id: customerId }, select: { codBlocked: true, refusalCount: true, erasedAt: true } });
    const { erasedAt, ...before } = found;
    // Switching it back on forgives past refusals, so one more refusal does not block the number at once.
    // An erased customer's number was kept only for this list: once off it, the number goes too.
    await tx.customer.update({
      where: { id: customerId },
      data: blocked ? { codBlocked: true } : { codBlocked: false, refusalCount: 0, ...(erasedAt ? { phone: `erased:${customerId}` } : {}) },
    });
    if (erasedAt && !blocked) {
      await tx.order.updateMany({ where: { customerId }, data: { shipPhone: "" } });
      // Discount uses kept the number for the same reason; it goes from them too.
      await tx.discountRedemption.updateMany({ where: { order: { customerId } }, data: { phone: `erased:${customerId}` } });
    }
    await audit(tx, { staffId: staff.id, action: blocked ? "customer.codOff" : "customer.codOn", entity: "Customer", entityId: customerId, before, after: { codBlocked: blocked } });
  }, TX);
}

/**
 * Cancels orders nobody confirmed within the window (client question O3), but only those staff
 * have tried to call at least once: an order nobody called stays open and shows as overdue.
 * Runs from the hourly cron job. Returns the number cancelled.
 */
export async function cancelUnconfirmed(now = new Date()) {
  const cutoff = new Date(now.getTime() - ORDER_RULES.autoCancelHours * 3_600_000);
  const stale = await db.order.findMany({ where: { status: "NEW", createdAt: { lt: cutoff }, callAttempts: { gt: 0 } }, select: { id: true }, take: 200 });
  let cancelled = 0;
  for (const { id } of stale) {
    const done = await db.$transaction(async (tx) => {
      const { status } = await lockOrder(tx, id);
      if (status !== "NEW") return false;
      const reason = `Not confirmed within ${ORDER_RULES.autoCancelHours} hours`;
      await close(tx, id, "CANCELLED", reason);
      await tx.orderStatusChange.create({ data: { orderId: id, from: "NEW", to: "CANCELLED", actor: "system", note: reason } });
      return true;
    }, TX);
    if (done) cancelled++;
  }
  return cancelled;
}

// ─── Reading ─────────────────────────────────────────────────────────────────

export const ORDERS_PAGE_SIZE = 30;

export async function orderCounts(staff: Staff) {
  const groups = await db.order.groupBy({ by: ["status"], _count: { _all: true } });
  const byStatus = new Map(groups.map((g) => [g.status, g._count._all]));
  return Object.fromEntries(queuesFor(staff.role).map((q) => [q, queues[q].statuses.reduce((n, s) => n + (byStatus.get(s) ?? 0), 0)])) as Partial<Record<Queue, number>>;
}

/** Orders in a queue, oldest first for work queues (newest first once done), with search by number, name or phone. */
export async function listOrders(staff: Staff, queue: Queue, query: string, page: number) {
  const q = query.trim().slice(0, 60);
  const number = Number(q.replace(/^zv-?/i, ""));
  const phone = can(staff.role, "orders.contact") ? normalisePkMobile(q) : null;
  const where: Prisma.OrderWhereInput = {
    status: { in: [...queues[queue].statuses] },
    ...(q
      ? {
          OR: [
            ...(Number.isInteger(number) && number > 0 && number < 2 ** 31 ? [{ number }] : []),
            { shipName: { contains: q, mode: "insensitive" as const } },
            ...(phone ? [{ shipPhone: phone }] : []),
          ],
        }
      : {}),
  };
  const working = queue !== "done" && queue !== "closed";
  const take = ORDERS_PAGE_SIZE;
  // Counted first, so a page past the end (an old link, a typed address) shows the last page, never an empty list.
  const total = await db.order.count({ where });
  const pages = Math.max(1, Math.ceil(total / take));
  const current = Math.min(Math.max(1, Number.isFinite(page) ? Math.trunc(page) : 1), pages);
  const [rows] = await Promise.all([
    db.order.findMany({
      where,
      orderBy: [{ createdAt: working ? "asc" : "desc" }, { id: "asc" }],
      skip: (current - 1) * take,
      take,
      select: {
        id: true,
        number: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        shipName: true,
        shipCity: true,
        totalMinor: true,
        giftWrap: true,
        callAttempts: true,
        closedReason: true,
        riskScore: true,
        advanceMinor: true,
        // The advance, if any: "due" while it is pending, "to refund" once a paid one's order is cancelled.
        payments: { where: { provider: ADVANCE_PROVIDER, status: { in: ["PENDING", "PAID"] } }, select: { id: true, status: true } },
        items: { select: { quantity: true } },
      },
    }),
  ]);
  return { total, page: current, pages, rows };
}

export async function getOrderForStaff(staff: Staff, orderId: string) {
  const order = await db.order.findUnique({
    where: { id: orderId },
    include: {
      items: { orderBy: { id: "asc" }, include: { variant: { select: { size: true, colour: true, product: { select: { id: true } } } } } },
      shipments: { orderBy: { createdAt: "desc" } },
      payments: { orderBy: { createdAt: "asc" } },
      history: { orderBy: { createdAt: "asc" } },
      notes: { orderBy: { createdAt: "asc" }, include: { staff: { select: { name: true } } } },
      whatsapp: { orderBy: { createdAt: "asc" } },
      customer: { select: { id: true, codBlocked: true, refusalCount: true, createdAt: true, erasedAt: true } },
    },
  });
  if (!order || !canOpen(staff.role, order.status)) return null;

  const [pastOrders, staffNames] = await Promise.all([
    db.order.groupBy({ by: ["status"], where: { customerId: order.customerId, id: { not: order.id } }, _count: { _all: true } }),
    db.staffUser.findMany({ where: { id: { in: [...new Set(order.history.map((h) => h.actor))] } }, select: { id: true, name: true } }),
  ]);
  const names = new Map(staffNames.map((s) => [s.id, s.name]));
  const actorName = (actor: string) => names.get(actor) ?? (actor === "customer" ? "Customer" : actor === "system" ? "Automatic" : actor === "courier" ? "Courier" : "Staff");

  const past = Object.fromEntries(pastOrders.map((g) => [g.status, g._count._all])) as Partial<Record<OrderStatus, number>>;
  const contact = can(staff.role, "orders.contact");
  return {
    ...order,
    // Packers see the delivery address but not the phone number (client question O6).
    shipPhone: contact ? order.shipPhone : null,
    history: order.history.map((h) => ({ ...h, actorName: actorName(h.actor) })),
    pastOrders: {
      total: Object.values(past).reduce((n, c) => n + (c ?? 0), 0),
      delivered: (past.DELIVERED ?? 0) + (past.CASH_RECEIVED ?? 0),
      returned: past.RETURNED_TO_ORIGIN ?? 0,
      cancelled: past.CANCELLED ?? 0,
    },
  };
}

/** Orders for packing slips: the given ids, or the whole packing queue. Packers can print. */
export async function ordersForSlips(staff: Staff, ids: string[]) {
  const orders = await db.order.findMany({
    where: ids.length ? { id: { in: ids.slice(0, 100) } } : { status: "CONFIRMED" },
    orderBy: { createdAt: "asc" },
    take: 100,
    include: { items: { orderBy: { id: "asc" } }, shipments: { orderBy: { createdAt: "desc" }, take: 1 } },
  });
  return orders.filter((o) => canOpen(staff.role, o.status));
}
