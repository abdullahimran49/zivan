import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { courierOptions } from "@/lib/admin/order-flow";
import { clampPage } from "@/lib/admin/paging";
import { db } from "@/lib/db";
import { priceLines } from "@/lib/orders";
import { getStoreSettings } from "@/lib/settings";
import { cityFee } from "@/lib/store-settings";
import { audit } from "@/lib/staff/audit";
import type { Staff } from "@/lib/staff/session";
import {
  checkRefund,
  creditFor,
  exchangeQueues,
  exchangeWindow,
  openStatuses,
  parseRequest,
  requestable,
  settlement,
  TRACKING_PATTERN,
  type ExchangeQueue,
  type ExchangeStatus,
  type RefundMethod,
  type RequestErrors,
  type RequestInput,
} from "./rules";

/**
 * Exchanges and refunds in the database. Every change locks the row it changes, checks the status
 * it is in now (two staff can have the same request open, a customer can submit twice), and writes
 * the audit entry and any stock change in the same transaction.
 */

type Tx = Prisma.TransactionClient;
const TX = { maxWait: 10_000, timeout: 20_000 };

export class ExchangeError extends Error {}

const DELIVERED = ["DELIVERED", "CASH_RECEIVED"] as const;

/** When the order reached the customer: the courier's delivery time, else when staff marked it delivered. */
export async function deliveredAt(tx: Tx | typeof db, orderId: string) {
  const shipment = await tx.shipment.findFirst({ where: { orderId, deliveredAt: { not: null } }, orderBy: { deliveredAt: "desc" }, select: { deliveredAt: true } });
  if (shipment?.deliveredAt) return shipment.deliveredAt;
  const change = await tx.orderStatusChange.findFirst({ where: { orderId, to: "DELIVERED" }, orderBy: { createdAt: "asc" }, select: { createdAt: true } });
  return change?.createdAt ?? null;
}

type Requester = { kind: "customer" } | { kind: "staff"; staff: Staff };
export type RequestResult = { ok: true; id: string } | { ok: false; message?: string; errors?: RequestErrors };

/**
 * Opens an exchange or refund request on a delivered order. Customers only within the window and
 * one request in progress per order; staff (recording a WhatsApp request) may do it after the
 * window closes.
 */
export async function requestExchange(orderId: string, input: RequestInput, who: Requester, now = new Date()): Promise<RequestResult> {
  return db.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
    if (!locked[0]) return { ok: false, message: "We could not find that order." };
    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      select: {
        status: true,
        subtotalMinor: true,
        discountMinor: true,
        replacementFor: { select: { id: true } },
        items: { select: { id: true, quantity: true, unitPriceMinor: true } },
        exchanges: { select: { status: true, items: { select: { orderItemId: true, quantity: true } } } },
      },
    });
    if (!(DELIVERED as readonly string[]).includes(order.status)) return { ok: false, message: "Exchanges open once your order has been delivered." };
    if (who.kind === "customer" && !exchangeWindow(await deliveredAt(tx, orderId), now).open) {
      return { ok: false, message: "The 7 days for exchanges on this order have passed. Message us on WhatsApp and we will see what we can do." };
    }
    if (order.exchanges.some((e) => openStatuses.includes(e.status as ExchangeStatus))) return { ok: false, message: "This order already has an exchange in progress." };

    const taken = order.exchanges.filter((e) => e.status !== "REJECTED").flatMap((e) => e.items);
    const parsed = parseRequest(input, requestable(order.items, taken));
    if (!parsed.ok) return { ok: false, errors: parsed.errors };
    const { items, reasonCode, reason, isRefund, wanted } = parsed.value;
    const byId = new Map(order.items.map((i) => [i.id, i]));
    const creditMinor = creditFor(items.map((i) => ({ unitPriceMinor: byId.get(i.orderItemId)!.unitPriceMinor, quantity: i.quantity })), {
      subtotalMinor: order.subtotalMinor,
      // On a replacement, the "discount" is the credit of the pieces sent back: the customer paid that
      // money on the first order, so the replacement is worth its full price.
      discountMinor: order.replacementFor ? 0 : order.discountMinor,
    });

    const exchange = await tx.exchange.create({
      data: {
        orderId,
        isRefund,
        reasonCode,
        reason,
        wanted,
        creditMinor,
        requestedBy: who.kind === "staff" ? who.staff.id : "customer",
        items: { create: items },
      },
      select: { id: true },
    });
    if (who.kind === "staff") {
      await audit(tx, { staffId: who.staff.id, action: "exchange.request", entity: "Exchange", entityId: exchange.id, after: { orderId, isRefund, reasonCode, items, creditMinor } });
    }
    return { ok: true, id: exchange.id };
  }, TX);
}

/** Locks the exchange and returns it as it is now. */
async function lockExchange(tx: Tx, id: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Exchange" WHERE id = ${id} FOR UPDATE`;
  if (!rows[0]) throw new ExchangeError("This request no longer exists.");
  return tx.exchange.findUniqueOrThrow({
    where: { id },
    include: { items: { include: { orderItem: { select: { variantId: true, name: true } } } }, order: { select: { id: true, number: true, shipCity: true } } },
  });
}

function expect(status: string, allowed: ExchangeStatus[]) {
  if (!(allowed as string[]).includes(status)) throw new ExchangeError("Someone else has already moved this request on. The page now shows where it is.");
}

/** Approves a request and records the reverse pickup booked with the courier. */
export async function approveExchange(staff: Staff, id: string, input: { shopPaysDelivery: boolean; courier: string; trackingNumber: string }) {
  if (!courierOptions.some((c) => c.value === input.courier)) throw new ExchangeError("Choose the courier collecting the piece.");
  const tracking = input.trackingNumber.trim();
  if (!TRACKING_PATTERN.test(tracking)) throw new ExchangeError("Enter the pickup's tracking number (letters, numbers and dashes).");
  const { delivery } = await getStoreSettings();
  return db.$transaction(async (tx) => {
    const e = await lockExchange(tx, id);
    expect(e.status, ["REQUESTED"]);
    // The pickup costs what delivery to the customer's city costs (O8), never the free-delivery rate.
    const data = { status: "APPROVED" as const, shopPaysDelivery: input.shopPaysDelivery, feeMinor: input.shopPaysDelivery ? 0 : cityFee(e.order.shipCity, delivery), pickupCourier: input.courier, pickupTracking: tracking, approvedAt: new Date() };
    await tx.exchange.update({ where: { id }, data });
    await audit(tx, { staffId: staff.id, action: "exchange.approve", entity: "Exchange", entityId: id, before: { status: e.status }, after: data });
  }, TX);
}

export async function rejectExchange(staff: Staff, id: string, reason: string) {
  const text = reason.trim().slice(0, 300);
  if (text.length < 3) throw new ExchangeError("Say why, so the team can tell the customer.");
  return db.$transaction(async (tx) => {
    const e = await lockExchange(tx, id);
    expect(e.status, ["REQUESTED", "APPROVED"]);
    const data = { status: "REJECTED" as const, rejectReason: text, closedAt: new Date() };
    await tx.exchange.update({ where: { id }, data });
    await audit(tx, { staffId: staff.id, action: "exchange.reject", entity: "Exchange", entityId: id, before: { status: e.status }, after: data });
  }, TX);
}

/**
 * The piece is back and checked. Items marked sellable go back in stock (sizes deleted since are
 * skipped); faulty ones stay out. Returns whether stock changed, so the catalog can be refreshed.
 * A refund that comes to nothing (the delivery fee is as much as the pieces) is closed here: there is
 * no payment to log, and left open it would block any other request on the order.
 */
export async function receiveExchange(staff: Staff, id: string, input: { restock: string[]; note: string }) {
  return db.$transaction(async (tx) => {
    const e = await lockExchange(tx, id);
    expect(e.status, ["APPROVED"]);
    const back = new Set(input.restock);
    let restocked = 0;
    for (const item of e.items) {
      if (!back.has(item.id) || !item.orderItem.variantId) continue;
      const done = await tx.variant.updateMany({ where: { id: item.orderItem.variantId }, data: { stock: { increment: item.quantity } } });
      if (done.count === 1) {
        await tx.exchangeItem.update({ where: { id: item.id }, data: { restocked: true } });
        restocked += item.quantity;
      }
    }
    const now = new Date();
    const closed = e.isRefund && settlement(e).refund === 0;
    const data = { status: closed ? ("COMPLETED" as const) : ("RECEIVED" as const), receivedAt: now, ...(closed ? { closedAt: now } : {}), inspectionNote: input.note.trim().slice(0, 500) || null };
    await tx.exchange.update({ where: { id }, data });
    await audit(tx, { staffId: staff.id, action: "exchange.receive", entity: "Exchange", entityId: id, before: { status: e.status }, after: { ...data, restockedUnits: restocked } });
    return { restocked: restocked > 0, ...(closed ? { closed } : {}) };
  }, TX);
}

/** What is still owed to the customer for this request, once any replacement is known. */
async function refundDue(tx: Tx, e: { isRefund: boolean; creditMinor: number; feeMinor: number; replacementOrderId: string | null }) {
  if (e.isRefund) return settlement(e).refund;
  if (!e.replacementOrderId) return null; // the replacement decides it
  const r = await tx.order.findUniqueOrThrow({ where: { id: e.replacementOrderId }, select: { subtotalMinor: true } });
  return settlement({ ...e, replacementMinor: r.subtotalMinor }).refund;
}

/**
 * Logs the refund sent to the customer, with the receipt already stored privately, and closes the
 * request. The amount may be less than what is due (a partial refund staff agreed), never more than
 * what is due (the pieces' credit less any delivery fee owed or replacement sent).
 */
export async function recordRefund(staff: Staff, id: string, input: { amountMinor: number; method: RefundMethod; reference: string; proofKey: string }) {
  return db.$transaction(async (tx) => {
    const e = await lockExchange(tx, id);
    expect(e.status, ["RECEIVED"]);
    const due = await refundDue(tx, e);
    if (due === null) throw new ExchangeError("Send the replacement first; the refund is the difference.");
    if (due === 0) throw new ExchangeError("Nothing is owed on this request.");
    const problem = checkRefund(input, due);
    if (problem) throw new ExchangeError(problem);
    const now = new Date();
    const data = { refundMinor: input.amountMinor, refundMethod: input.method, refundReference: input.reference.trim().slice(0, 80), refundProof: input.proofKey, refundedAt: now, status: "COMPLETED" as const, closedAt: now };
    await tx.exchange.update({ where: { id }, data });
    await audit(tx, { staffId: staff.id, action: "exchange.refund", entity: "Exchange", entityId: id, before: { status: e.status }, after: { ...data, due } });
  }, TX);
}

/**
 * Sends the replacement: a new, already-confirmed order to the same address, priced as the shop is
 * now, with the returned pieces' credit applied (O9). The customer pays any balance in cash on
 * delivery; if the replacement costs less, the request stays open for the refund of the difference.
 */
export async function sendReplacement(staff: Staff, id: string, lines: { sku: string; quantity: number }[]) {
  const wanted = lines.map((l) => ({ sku: l.sku.trim().toUpperCase(), quantity: l.quantity })).filter((l) => l.sku);
  if (wanted.length === 0) throw new ExchangeError("Add the SKU of the replacement piece.");
  if (wanted.length > 5 || wanted.some((l) => !/^[A-Z0-9-]{3,40}$/.test(l.sku) || !Number.isInteger(l.quantity) || l.quantity < 1 || l.quantity > 5)) {
    throw new ExchangeError("Check the SKUs and quantities (1 to 5 of each).");
  }
  if (new Set(wanted.map((l) => l.sku)).size !== wanted.length) throw new ExchangeError("List each SKU once.");
  return db.$transaction(async (tx) => {
    const e = await lockExchange(tx, id);
    expect(e.status, ["RECEIVED"]);
    if (e.isRefund) throw new ExchangeError("The customer asked for a refund, not a replacement.");
    if (e.replacementOrderId) throw new ExchangeError("A replacement has already been sent for this request.");

    const variants = await tx.variant.findMany({ where: { sku: { in: wanted.map((l) => l.sku) } }, select: { id: true, sku: true, costMinor: true } });
    const missing = wanted.find((l) => !variants.some((v) => v.sku === l.sku));
    if (missing) throw new ExchangeError(`No piece has the SKU ${missing.sku}.`);
    const priced = await priceLines(wanted.map((l) => ({ variantId: variants.find((v) => v.sku === l.sku)!.id, quantity: l.quantity })), undefined, tx);
    if (priced.length !== wanted.length) throw new ExchangeError("A replacement piece is not on sale (hidden or archived).");
    for (const l of priced) {
      const taken = await tx.$executeRaw`UPDATE "Variant" SET stock = stock - ${l.quantity}::int WHERE id = ${l.variantId} AND stock - reserved >= ${l.quantity}::int`;
      if (taken !== 1) throw new ExchangeError(`${l.sku} does not have ${l.quantity} in stock.`);
    }

    const original = await tx.order.findUniqueOrThrow({ where: { id: e.orderId } });
    const value = priced.reduce((s, l) => s + l.priceMinor * l.quantity, 0);
    const { customerPays, refund } = settlement({ isRefund: false, creditMinor: e.creditMinor, feeMinor: e.feeMinor, replacementMinor: value });
    const costs = new Map(variants.map((v) => [v.id, v.costMinor]));
    const replacement = await tx.order.create({
      data: {
        customerId: original.customerId,
        status: "CONFIRMED",
        shipName: original.shipName,
        shipPhone: original.shipPhone,
        shipLine1: original.shipLine1,
        shipLine2: original.shipLine2,
        shipArea: original.shipArea,
        shipCity: original.shipCity,
        shipProvince: original.shipProvince,
        subtotalMinor: value,
        shippingMinor: e.feeMinor,
        // The returned pieces' credit, as far as this order uses it.
        discountMinor: value + e.feeMinor - customerPays,
        discountCode: "EXCHANGE",
        totalMinor: customerPays,
        confirmedVia: "exchange",
        customerNote: `Replacement for exchange on ZV-${e.order.number}`,
        items: {
          create: priced.map((l) => ({
            productId: l.productId,
            variantId: l.variantId,
            sku: l.sku,
            name: l.name,
            variantLabel: l.variantLabel,
            line: l.line === "silver" ? "SILVER" : "FASHION",
            unitPriceMinor: l.priceMinor,
            unitCostMinor: costs.get(l.variantId) ?? null,
            quantity: l.quantity,
            lineTotalMinor: l.priceMinor * l.quantity,
          })),
        },
        payments: { create: { method: "COD", status: "PENDING", amountMinor: customerPays } },
        history: { create: [{ to: "NEW", actor: staff.id, note: `Replacement for exchange on ZV-${e.order.number}` }, { from: "NEW", to: "CONFIRMED", actor: staff.id, note: "Confirmed with the exchange" }] },
      },
      select: { id: true, number: true },
    });
    const done = refund === 0;
    const data = { replacementOrderId: replacement.id, ...(done ? { status: "COMPLETED" as const, closedAt: new Date() } : {}) };
    await tx.exchange.update({ where: { id }, data });
    await audit(tx, { staffId: staff.id, action: "exchange.replace", entity: "Exchange", entityId: id, before: { status: e.status }, after: { ...data, value, customerPays, refundDue: refund } });
    return { orderId: replacement.id, number: replacement.number, customerPays, refundDue: refund };
  }, TX);
}

// ─── Reading ──────────────────────────────────────────────────────────────────

export async function exchangeCounts() {
  const groups = await db.exchange.groupBy({ by: ["status"], _count: { _all: true } });
  const by = new Map(groups.map((g) => [g.status, g._count._all]));
  return Object.fromEntries(Object.entries(exchangeQueues).map(([q, def]) => [q, def.statuses.reduce((n, s) => n + (by.get(s) ?? 0), 0)])) as Record<ExchangeQueue, number>;
}

export async function listExchanges(queue: ExchangeQueue, page = 1) {
  const statuses = [...exchangeQueues[queue].statuses];
  const take = 30;
  const total = await db.exchange.count({ where: { status: { in: statuses } } });
  const { page: current, pages } = clampPage(page, total, take);
  const rows = await db.exchange.findMany({
    where: { status: { in: statuses } },
    orderBy: [{ createdAt: queue === "done" || queue === "rejected" ? "desc" : "asc" }, { id: "asc" }],
    skip: (current - 1) * take,
    take,
    select: {
      id: true,
      status: true,
      isRefund: true,
      reasonCode: true,
      creditMinor: true,
      createdAt: true,
      order: { select: { number: true, shipName: true, shipCity: true } },
      items: { select: { quantity: true, orderItem: { select: { name: true } } } },
    },
  });
  return { total, rows, page: current, pages };
}

/** One request with everything staff need to decide and settle it. */
export async function getExchange(id: string) {
  const e = await db.exchange.findUnique({
    where: { id },
    include: {
      order: { select: { id: true, number: true, shipName: true, shipPhone: true, shipCity: true, subtotalMinor: true, discountMinor: true, createdAt: true } },
      items: { include: { orderItem: { select: { name: true, variantLabel: true, sku: true, unitPriceMinor: true, quantity: true } } } },
      replacementOrder: { select: { id: true, number: true, subtotalMinor: true, totalMinor: true, status: true } },
    },
  });
  if (!e) return null;
  const due = e.status === "RECEIVED" ? await refundDue(db as unknown as Tx, e) : null;
  return { ...e, refundDue: due, deliveredAt: await deliveredAt(db, e.order.id) };
}

/** What the customer sees about their requests on their order page. No staff notes. */
export async function exchangesForShopper(orderId: string, now = new Date()) {
  const [exchanges, delivered] = await Promise.all([
    db.exchange.findMany({
      where: { orderId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        status: true,
        isRefund: true,
        reasonCode: true,
        wanted: true,
        feeMinor: true,
        creditMinor: true,
        refundMinor: true,
        refundedAt: true,
        pickupTracking: true,
        rejectReason: true,
        createdAt: true,
        items: { select: { quantity: true, orderItem: { select: { name: true, variantLabel: true } } } },
        replacementOrder: { select: { number: true, status: true } },
      },
    }),
    deliveredAt(db, orderId),
  ]);
  return { exchanges, window: exchangeWindow(delivered, now), deliveredAt: delivered };
}
