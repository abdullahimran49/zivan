import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { OrderAction } from "../admin/order-flow";
import { moveOrder } from "../admin/orders";
import { db } from "../db";
import { placeCodOrder, priceLines, totalsFor } from "../orders";
import { getStoreSettings } from "../settings";
import type { Role } from "../staff/roles";
import type { Staff } from "../staff/session";
import { approveExchange, ExchangeError, exchangesForShopper, getExchange, receiveExchange, recordRefund, rejectExchange, requestExchange, sendReplacement } from "./exchanges";

/** Exchanges and refunds against a real Postgres. Everything created here is removed afterwards. */

const run = randomBytes(4).toString("hex");
const made = { staff: [] as string[], products: [] as string[], phones: [] as string[] };
let categoryId = "";
let owner: Staff;
let fee = 0;

beforeAll(async () => {
  categoryId = (await db.category.create({ data: { line: "FASHION", slug: `ex-${run}`, name: `Exchanges ${run}` } })).id;
  owner = await staff("OWNER");
  fee = (await getStoreSettings()).deliveryFeeMinor;
});

afterAll(async () => {
  await db.order.deleteMany({ where: { shipPhone: { in: made.phones } } });
  await db.address.deleteMany({ where: { phone: { in: made.phones } } });
  await db.customer.deleteMany({ where: { phone: { in: made.phones } } });
  await db.product.deleteMany({ where: { id: { in: made.products } } });
  await db.category.delete({ where: { id: categoryId } });
  await db.auditLog.deleteMany({ where: { staffId: { in: made.staff } } });
  await db.staffUser.deleteMany({ where: { id: { in: made.staff } } });
  await db.$disconnect();
});

async function staff(role: Role): Promise<Staff> {
  const u = await db.staffUser.create({ data: { email: `ex-${run}-${randomBytes(3).toString("hex")}@zivan.test`, name: `EX ${role}`, role, twoFactorEnabled: true } });
  made.staff.push(u.id);
  return { id: u.id, name: u.name, email: u.email, role, twoFactorEnabled: true };
}

async function piece(price: number, stock: number) {
  const slug = `ex-${run}-${randomBytes(3).toString("hex")}`;
  const p = await db.product.create({
    data: { line: "FASHION", categoryId, slug, name: `Piece ${slug}`, status: "LIVE", variants: { create: { sku: slug.toUpperCase(), priceMinor: price, stock, isDefault: true } } },
    include: { variants: true },
  });
  made.products.push(p.id);
  return { variantId: p.variants[0].id, sku: p.variants[0].sku };
}

/** A delivered order for `quantity` of a new piece at Rs 1,000. */
async function delivered(quantity = 2, { stock = 5, deliver = true } = {}) {
  const pc = await piece(100_000, stock);
  const p = `+923${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
  made.phones.push(p);
  const lines = [{ variantId: pc.variantId, quantity }];
  const total = totalsFor(await priceLines(lines), await getStoreSettings()).totalMinor;
  const placed = await placeCodOrder({ cartId: randomUUID(), lines, expectedTotalMinor: total, shopper: { name: "Ex Test", phone: p, city: "Lahore", line1: "House 1", giftWrap: false } });
  const steps: OrderAction[] = ["confirm", "pack", "book", "ship", ...(deliver ? (["deliver"] as const) : [])];
  for (const step of steps) {
    await moveOrder(owner, placed.id, step, step === "book" ? { courier: "postex", trackingNumber: `T-${randomBytes(3).toString("hex")}` } : {});
  }
  const item = await db.orderItem.findFirstOrThrow({ where: { orderId: placed.id } });
  return { id: placed.id, itemId: item.id, ...pc };
}

const stockOf = async (variantId: string) => (await db.variant.findUniqueOrThrow({ where: { id: variantId } })).stock;
const ask = (itemId: string, qty: number, extra: Partial<{ reasonCode: string; reason: string; isRefund: boolean; wanted: string }> = {}) => ({
  quantities: { [itemId]: qty },
  reasonCode: "WRONG_SIZE",
  reason: "",
  isRefund: false,
  wanted: "Size 8 please",
  ...extra,
});

describe("asking for an exchange", () => {
  it("opens one request per order, with the credit frozen, and refuses a second while it is open", async () => {
    const o = await delivered(2);
    const first = await requestExchange(o.id, ask(o.itemId, 1), { kind: "customer" });
    expect(first.ok).toBe(true);
    const saved = await db.exchange.findUniqueOrThrow({ where: { id: (first as { id: string }).id }, include: { items: true } });
    expect(saved).toMatchObject({ status: "REQUESTED", creditMinor: 100_000, requestedBy: "customer", wanted: "Size 8 please" });
    expect(saved.items).toMatchObject([{ orderItemId: o.itemId, quantity: 1 }]);
    expect(await requestExchange(o.id, ask(o.itemId, 1), { kind: "customer" })).toEqual({ ok: false, message: "This order already has an exchange in progress." });
  });

  it("creates only one request when the form is sent twice at once", async () => {
    const o = await delivered(2);
    const results = await Promise.all([requestExchange(o.id, ask(o.itemId, 1), { kind: "customer" }), requestExchange(o.id, ask(o.itemId, 1), { kind: "customer" })]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await db.exchange.count({ where: { orderId: o.id } })).toBe(1);
  });

  it("waits for delivery, closes after 7 days for customers, and lets staff record a late request", async () => {
    const notYet = await delivered(1, { deliver: false });
    expect(await requestExchange(notYet.id, ask(notYet.itemId, 1), { kind: "customer" })).toMatchObject({ ok: false, message: expect.stringMatching(/delivered/) });

    const o = await delivered(1);
    await db.shipment.updateMany({ where: { orderId: o.id }, data: { deliveredAt: new Date(Date.now() - 8 * 86_400_000) } });
    expect(await requestExchange(o.id, ask(o.itemId, 1), { kind: "customer" })).toMatchObject({ ok: false, message: expect.stringMatching(/7 days/) });
    const late = await requestExchange(o.id, ask(o.itemId, 1), { kind: "staff", staff: owner });
    expect(late.ok).toBe(true);
    expect(await db.exchange.findUniqueOrThrow({ where: { id: (late as { id: string }).id } })).toMatchObject({ requestedBy: owner.id });
  });

  it("never lets the same piece be returned twice, but frees it again if the request is declined", async () => {
    const o = await delivered(2);
    const a = await requestExchange(o.id, ask(o.itemId, 2), { kind: "customer" });
    await rejectExchange(owner, (a as { id: string }).id, "Worn, not in its box");
    expect(await requestExchange(o.id, ask(o.itemId, 3), { kind: "customer" })).toMatchObject({ ok: false, errors: { items: "You can choose at most 2 of a piece." } });
    const b = await requestExchange(o.id, ask(o.itemId, 1, { isRefund: true }), { kind: "customer" });
    expect(b.ok).toBe(true);
    // Settle b, then only one piece is left to ask about.
    const id = (b as { id: string }).id;
    await approveExchange(owner, id, { shopPaysDelivery: false, courier: "postex", trackingNumber: "RP-1001" });
    await receiveExchange(owner, id, { restock: [], note: "" });
    // The delivery fee owed comes off: the full price of the piece is more than is due.
    await expect(recordRefund(owner, id, { amountMinor: 100_000, method: "JAZZCASH", reference: "JC-77", proofKey: `refunds/${id}/aaaaaaaaaaaaaaaaaaaa.webp` })).rejects.toThrow(/more than is owed/);
    await recordRefund(owner, id, { amountMinor: 100_000 - fee, method: "JAZZCASH", reference: "JC-77", proofKey: `refunds/${id}/aaaaaaaaaaaaaaaaaaaa.webp` });
    expect(await requestExchange(o.id, ask(o.itemId, 2), { kind: "customer" })).toMatchObject({ ok: false, errors: { items: "You can choose at most 1 of a piece." } });
    expect((await requestExchange(o.id, ask(o.itemId, 1), { kind: "customer" })).ok).toBe(true);
  });

  it("refuses lines from another order", async () => {
    const a = await delivered(1);
    const b = await delivered(1);
    expect(await requestExchange(a.id, ask(b.itemId, 1), { kind: "customer" })).toMatchObject({ ok: false, errors: { items: "Choose pieces from this order." } });
  });
});

describe("settling", () => {
  it("refunds the customer's mistake less the delivery fee, putting the piece back in stock", async () => {
    const o = await delivered(2);
    const before = await stockOf(o.variantId);
    const r = await requestExchange(o.id, ask(o.itemId, 2, { reasonCode: "CHANGED_MIND", isRefund: true }), { kind: "customer" });
    const id = (r as { id: string }).id;
    await approveExchange(owner, id, { shopPaysDelivery: false, courier: "leopards", trackingNumber: "LP-55501" });
    const item = await db.exchangeItem.findFirstOrThrow({ where: { exchangeId: id } });
    expect(await receiveExchange(owner, id, { restock: [item.id], note: "Unworn, in its box" })).toEqual({ restocked: true });
    expect(await stockOf(o.variantId)).toBe(before + 2);
    expect((await getExchange(id))!.refundDue).toBe(200_000 - fee);

    const proofKey = `refunds/${id}/bbbbbbbbbbbbbbbbbbbb.webp`;
    await expect(recordRefund(owner, id, { amountMinor: 200_001, method: "BANK", reference: "IBFT-1", proofKey })).rejects.toThrow(/more than/);
    await recordRefund(owner, id, { amountMinor: 200_000 - fee, method: "BANK", reference: "IBFT-1", proofKey });
    expect(await db.exchange.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: "COMPLETED", refundMinor: 200_000 - fee, refundMethod: "BANK", refundProof: proofKey });
    await expect(recordRefund(owner, id, { amountMinor: 1_000, method: "BANK", reference: "IBFT-2", proofKey })).rejects.toThrow(ExchangeError);
    expect(await db.auditLog.count({ where: { entity: "Exchange", entityId: id } })).toBe(3);
  });

  it("keeps a faulty piece out of stock, and the shop pays the delivery", async () => {
    const o = await delivered(1);
    const before = await stockOf(o.variantId);
    const r = await requestExchange(o.id, ask(o.itemId, 1, { reasonCode: "FAULTY", reason: "Stone fell out", isRefund: true }), { kind: "customer" });
    const id = (r as { id: string }).id;
    await approveExchange(owner, id, { shopPaysDelivery: true, courier: "postex", trackingNumber: "RP-2002" });
    expect(await receiveExchange(owner, id, { restock: [], note: "Stone missing" })).toEqual({ restocked: false });
    expect(await stockOf(o.variantId)).toBe(before);
    expect((await getExchange(id))!.refundDue).toBe(100_000);
  });

  it("sends a dearer replacement with the balance in cash on delivery, taking its stock", async () => {
    const o = await delivered(1);
    const dearer = await piece(150_000, 3);
    const r = await requestExchange(o.id, ask(o.itemId, 1), { kind: "customer" });
    const id = (r as { id: string }).id;
    await approveExchange(owner, id, { shopPaysDelivery: false, courier: "postex", trackingNumber: "RP-3003" });
    await receiveExchange(owner, id, { restock: [], note: "" });
    const sent = await sendReplacement(owner, id, [{ sku: dearer.sku.toLowerCase(), quantity: 1 }]);
    expect(sent).toMatchObject({ customerPays: 50_000 + fee, refundDue: 0 });
    expect(await stockOf(dearer.variantId)).toBe(2);
    const order = await db.order.findUniqueOrThrow({ where: { id: sent.orderId }, include: { payments: true, history: true } });
    expect(order).toMatchObject({ status: "CONFIRMED", subtotalMinor: 150_000, shippingMinor: fee, discountMinor: 100_000, totalMinor: 50_000 + fee, discountCode: "EXCHANGE", shipPhone: (await db.order.findUniqueOrThrow({ where: { id: o.id } })).shipPhone });
    expect(order.payments).toMatchObject([{ method: "COD", amountMinor: 50_000 + fee }]);
    expect(await db.exchange.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: "COMPLETED", replacementOrderId: sent.orderId });
    await expect(sendReplacement(owner, id, [{ sku: dearer.sku, quantity: 1 }])).rejects.toThrow(ExchangeError);
  });

  it("refunds the difference when the replacement costs less", async () => {
    const o = await delivered(1);
    const cheaper = await piece(60_000, 3);
    const r = await requestExchange(o.id, ask(o.itemId, 1, { reasonCode: "WRONG_ITEM", reason: "Sent a silver ring" }), { kind: "customer" });
    const id = (r as { id: string }).id;
    await approveExchange(owner, id, { shopPaysDelivery: true, courier: "postex", trackingNumber: "RP-4004" });
    await receiveExchange(owner, id, { restock: [], note: "" });
    await expect(recordRefund(owner, id, { amountMinor: 40_000, method: "EASYPAISA", reference: "EP-1", proofKey: `refunds/${id}/cccccccccccccccccccc.webp` })).rejects.toThrow(/replacement first/);
    const sent = await sendReplacement(owner, id, [{ sku: cheaper.sku, quantity: 1 }]);
    expect(sent).toMatchObject({ customerPays: 0, refundDue: 40_000 });
    expect(await db.order.findUniqueOrThrow({ where: { id: sent.orderId } })).toMatchObject({ totalMinor: 0, discountMinor: 60_000 });
    expect((await getExchange(id))!).toMatchObject({ status: "RECEIVED", refundDue: 40_000 });
    await recordRefund(owner, id, { amountMinor: 40_000, method: "EASYPAISA", reference: "EP-1", proofKey: `refunds/${id}/cccccccccccccccccccc.webp` });
    expect((await db.exchange.findUniqueOrThrow({ where: { id } })).status).toBe("COMPLETED");
  });

  it("values a replacement at its full price when it comes back too", async () => {
    const o = await delivered(1);
    const same = await piece(100_000, 3);
    const first = (await requestExchange(o.id, ask(o.itemId, 1), { kind: "customer" })) as { id: string };
    await approveExchange(owner, first.id, { shopPaysDelivery: true, courier: "postex", trackingNumber: "RP-7001" });
    await receiveExchange(owner, first.id, { restock: [], note: "" });
    const sent = await sendReplacement(owner, first.id, [{ sku: same.sku, quantity: 1 }]);
    expect(sent.customerPays).toBe(0);
    for (const step of ["pack", "book", "ship", "deliver"] as const) {
      await moveOrder(owner, sent.orderId, step, step === "book" ? { courier: "postex", trackingNumber: `T-${randomBytes(3).toString("hex")}` } : {});
    }
    const item = await db.orderItem.findFirstOrThrow({ where: { orderId: sent.orderId } });
    const again = (await requestExchange(sent.orderId, ask(item.id, 1, { reasonCode: "FAULTY", reason: "Clasp broke", isRefund: true }), { kind: "customer" })) as { id: string };
    expect((await db.exchange.findUniqueOrThrow({ where: { id: again.id } })).creditMinor).toBe(100_000);
  });

  it("closes a refund that the delivery fee uses up, so the order is not stuck", async () => {
    const o = await delivered(2);
    const r = (await requestExchange(o.id, ask(o.itemId, 1, { reasonCode: "CHANGED_MIND", isRefund: true }), { kind: "customer" })) as { id: string };
    await approveExchange(owner, r.id, { shopPaysDelivery: false, courier: "postex", trackingNumber: "RP-7002" });
    await db.exchange.update({ where: { id: r.id }, data: { creditMinor: fee } }); // a piece worth no more than the fee
    expect(await receiveExchange(owner, r.id, { restock: [], note: "" })).toEqual({ restocked: false, closed: true });
    expect(await db.exchange.findUniqueOrThrow({ where: { id: r.id } })).toMatchObject({ status: "COMPLETED", refundMinor: null, closedAt: expect.any(Date) });
    expect((await requestExchange(o.id, ask(o.itemId, 1), { kind: "customer" })).ok).toBe(true);
  });

  it("changes nothing when a replacement is out of stock or unknown", async () => {
    const o = await delivered(1);
    const scarce = await piece(100_000, 1);
    const r = await requestExchange(o.id, ask(o.itemId, 1), { kind: "customer" });
    const id = (r as { id: string }).id;
    await approveExchange(owner, id, { shopPaysDelivery: false, courier: "postex", trackingNumber: "RP-5005" });
    await receiveExchange(owner, id, { restock: [], note: "" });
    const orders = await db.order.count();
    await expect(sendReplacement(owner, id, [{ sku: scarce.sku, quantity: 2 }])).rejects.toThrow(/does not have 2 in stock/);
    await expect(sendReplacement(owner, id, [{ sku: "NOPE-0000", quantity: 1 }])).rejects.toThrow(/No piece has the SKU/);
    await expect(sendReplacement(owner, id, [{ sku: "'; DROP--", quantity: 1 }])).rejects.toThrow(/Check the SKUs/);
    expect(await stockOf(scarce.variantId)).toBe(1);
    expect(await db.order.count()).toBe(orders);
    expect((await db.exchange.findUniqueOrThrow({ where: { id } })).status).toBe("RECEIVED");
  });

  it("lets only one of two staff move the same request, and restocks once", async () => {
    const o = await delivered(1);
    const manager = await staff("MANAGER");
    const r = await requestExchange(o.id, ask(o.itemId, 1, { isRefund: true }), { kind: "customer" });
    const id = (r as { id: string }).id;
    const approvals = await Promise.allSettled([
      approveExchange(owner, id, { shopPaysDelivery: false, courier: "postex", trackingNumber: "RP-6006" }),
      approveExchange(manager, id, { shopPaysDelivery: true, courier: "tcs", trackingNumber: "RP-6007" }),
    ]);
    expect(approvals.filter((a) => a.status === "fulfilled")).toHaveLength(1);
    expect((approvals.find((a) => a.status === "rejected") as PromiseRejectedResult).reason).toBeInstanceOf(ExchangeError);

    const before = await stockOf(o.variantId);
    const item = await db.exchangeItem.findFirstOrThrow({ where: { exchangeId: id } });
    const receipts = await Promise.allSettled([receiveExchange(owner, id, { restock: [item.id], note: "" }), receiveExchange(manager, id, { restock: [item.id], note: "" })]);
    expect(receipts.filter((a) => a.status === "fulfilled")).toHaveLength(1);
    expect(await stockOf(o.variantId)).toBe(before + 1);
    // A declined request cannot be received or refunded.
    await expect(rejectExchange(owner, id, "Too late")).rejects.toThrow(ExchangeError);
  });

  it("checks the pickup details and shows the customer only their own requests", async () => {
    const o = await delivered(1);
    const r = await requestExchange(o.id, ask(o.itemId, 1), { kind: "customer" });
    const id = (r as { id: string }).id;
    await expect(approveExchange(owner, id, { shopPaysDelivery: false, courier: "dhl", trackingNumber: "RP-1" })).rejects.toThrow(/courier/);
    await expect(approveExchange(owner, id, { shopPaysDelivery: false, courier: "postex", trackingNumber: "<b>" })).rejects.toThrow(/tracking/);
    await expect(rejectExchange(owner, id, " ")).rejects.toThrow(/Say why/);
    const view = await exchangesForShopper(o.id);
    expect(view.window.open).toBe(true);
    expect(view.exchanges).toHaveLength(1);
    expect(view.exchanges[0]).not.toHaveProperty("inspectionNote");
    expect(view.exchanges[0]).not.toHaveProperty("refundProof");
  });
});
