import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "../db";
import { placeCodOrder, priceLines, totalsFor } from "../orders";
import { getStoreSettings } from "../settings";
import type { Role } from "../staff/roles";
import type { Staff } from "../staff/session";
import { ORDER_RULES } from "./order-flow";
import { cancelUnconfirmed, getOrderForStaff, logMissedCall, moveOrder, OrderError, setCodBlocked } from "./orders";

/** The staff side of orders against a real Postgres. Everything created here is removed afterwards. */

const run = randomBytes(4).toString("hex");
const made = { staff: [] as string[], products: [] as string[], phones: [] as string[] };
let categoryId = "";

beforeAll(async () => {
  categoryId = (await db.category.create({ data: { line: "FASHION", slug: `od-${run}`, name: `Orders desk ${run}` } })).id;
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
  const u = await db.staffUser.create({ data: { email: `od-${run}-${randomBytes(3).toString("hex")}@zivan.test`, name: `OD ${role}`, role, twoFactorEnabled: true } });
  made.staff.push(u.id);
  return { id: u.id, name: u.name, email: u.email, role, twoFactorEnabled: true };
}

function phone() {
  const p = `+923${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
  made.phones.push(p);
  return p;
}

/** A live piece with `stock` units, and an order for `quantity` of it. */
async function order(stock = 5, quantity = 2, p = phone()) {
  const slug = `od-${run}-${randomBytes(3).toString("hex")}`;
  const product = await db.product.create({
    data: { line: "FASHION", categoryId, slug, name: `Piece ${slug}`, status: "LIVE", variants: { create: { sku: slug.toUpperCase(), priceMinor: 100_000, stock, isDefault: true } } },
    include: { variants: true },
  });
  made.products.push(product.id);
  const variantId = product.variants[0].id;
  const lines = [{ variantId, quantity }];
  const total = totalsFor(await priceLines(lines), await getStoreSettings()).totalMinor;
  const placed = await placeCodOrder({ cartId: randomUUID(), lines, expectedTotalMinor: total, shopper: { name: "Desk Test", phone: p, city: "Lahore", line1: "House 1", giftWrap: false } });
  return { id: placed.id, variantId, phone: p };
}

const stockOf = async (variantId: string) => (await db.variant.findUniqueOrThrow({ where: { id: variantId } })).stock;

describe("moving orders", () => {
  it("runs the whole way to cash received, recording payment, shipment and history", async () => {
    const owner = await staff("OWNER");
    const o = await order();
    await moveOrder(owner, o.id, "confirm");
    await moveOrder(owner, o.id, "pack");
    await moveOrder(owner, o.id, "book", { courier: "postex", trackingNumber: "cx-123456" });
    await moveOrder(owner, o.id, "ship");
    await moveOrder(owner, o.id, "deliver");
    await moveOrder(owner, o.id, "cash", { reference: "PostEx payout 41" });

    const saved = await db.order.findUniqueOrThrow({ where: { id: o.id }, include: { payments: true, shipments: true, history: { orderBy: { createdAt: "asc" } } } });
    expect(saved.status).toBe("CASH_RECEIVED");
    expect(saved.confirmedVia).toBe("call");
    expect(saved.payments).toMatchObject([{ status: "PAID", reference: "PostEx payout 41" }]);
    expect(saved.shipments).toMatchObject([{ courier: "postex", trackingNumber: "CX-123456", codAmountMinor: saved.totalMinor, remittanceRef: "PostEx payout 41" }]);
    expect(saved.shipments[0].deliveredAt).not.toBeNull();
    expect(saved.history.map((h) => h.to)).toEqual(["NEW", "CONFIRMED", "PACKED", "BOOKED", "IN_TRANSIT", "DELIVERED", "CASH_RECEIVED"]);
    expect(saved.history.slice(1).every((h) => h.actor === owner.id)).toBe(true);
    expect(await stockOf(o.variantId)).toBe(3); // delivered pieces stay sold
    expect(await db.auditLog.count({ where: { entityId: o.id, staffId: owner.id } })).toBe(6);
  });

  it("puts the pieces back when an order is cancelled, and refuses to cancel it twice", async () => {
    const manager = await staff("MANAGER");
    const o = await order(5, 2);
    expect(await stockOf(o.variantId)).toBe(3);
    await moveOrder(manager, o.id, "cancel", { reason: "Customer cancelled" });
    expect(await stockOf(o.variantId)).toBe(5);
    const saved = await db.order.findUniqueOrThrow({ where: { id: o.id }, include: { payments: true } });
    expect(saved).toMatchObject({ status: "CANCELLED", closedReason: "Customer cancelled" });
    expect(saved.payments[0].status).toBe("FAILED");
    await expect(moveOrder(manager, o.id, "cancel", { reason: "Again" })).rejects.toThrow(/no longer applies/);
    expect(await stockOf(o.variantId)).toBe(5);
  });

  it("lets only one of two staff doing the same step at once succeed, so stock goes back once", async () => {
    const [a, b] = [await staff("OWNER"), await staff("MANAGER")];
    const o = await order(5, 1);
    const results = await Promise.allSettled([
      moveOrder(a, o.id, "cancel", { reason: "Customer cancelled" }),
      moveOrder(b, o.id, "cancel", { reason: "Fake or duplicate order" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason).toBeInstanceOf(OrderError);
    expect(await stockOf(o.variantId)).toBe(5);
    expect(await db.orderStatusChange.count({ where: { orderId: o.id, to: "CANCELLED" } })).toBe(1);
  });

  it("needs a tracking number to book, and changes nothing without one", async () => {
    const owner = await staff("OWNER");
    const o = await order();
    await moveOrder(owner, o.id, "confirm");
    await moveOrder(owner, o.id, "pack");
    await expect(moveOrder(owner, o.id, "book", { courier: "postex", trackingNumber: "" })).rejects.toThrow(/tracking number/);
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("PACKED");
    expect(await db.shipment.count({ where: { orderId: o.id } })).toBe(0);
  });

  it("lets packers pack and book confirmed orders, without seeing phone numbers", async () => {
    const [owner, packer] = [await staff("OWNER"), await staff("PACKER")];
    const o = await order();
    expect(await getOrderForStaff(packer, o.id)).toBeNull(); // still waiting for confirmation
    await expect(moveOrder(packer, o.id, "confirm")).rejects.toThrow(/role/);
    await moveOrder(owner, o.id, "confirm");
    const seen = await getOrderForStaff(packer, o.id);
    expect(seen?.shipPhone).toBeNull();
    expect(seen?.shipLine1).toBe("House 1");
    expect((await getOrderForStaff(owner, o.id))?.shipPhone).toBe(o.phone);
    await moveOrder(packer, o.id, "pack");
    await moveOrder(packer, o.id, "book", { courier: "leopards", trackingNumber: "LP99887766" });
    await expect(moveOrder(packer, o.id, "deliver")).rejects.toThrow(/role/);
  });
});

describe("refused parcels", () => {
  it(`switches cash on delivery off after ${ORDER_RULES.refusalsToBlock} refusals, and back on when staff allow it`, async () => {
    const owner = await staff("OWNER");
    const p = phone();
    for (let i = 0; i < ORDER_RULES.refusalsToBlock; i++) {
      const o = await order(5, 1, p);
      await moveOrder(owner, o.id, "confirm");
      await moveOrder(owner, o.id, "pack");
      await moveOrder(owner, o.id, "book", { courier: "postex", trackingNumber: `RT${i}000${run}` });
      await moveOrder(owner, o.id, "return", { reason: "Refused at the door", refused: true });
      expect(await stockOf(o.variantId)).toBe(5);
    }
    const customer = await db.customer.findUniqueOrThrow({ where: { phone: p } });
    expect(customer).toMatchObject({ refusalCount: ORDER_RULES.refusalsToBlock, codBlocked: true });
    await expect(order(5, 1, p)).rejects.toMatchObject({ code: "cod-blocked" });

    await setCodBlocked(owner, customer.id, false);
    expect(await db.customer.findUniqueOrThrow({ where: { phone: p } })).toMatchObject({ refusalCount: 0, codBlocked: false });
    await expect(order(5, 1, p)).resolves.toBeDefined();
  });

  it("does not count a parcel that could not be delivered as a refusal", async () => {
    const owner = await staff("OWNER");
    const o = await order(5, 1);
    await moveOrder(owner, o.id, "confirm");
    await moveOrder(owner, o.id, "pack");
    await moveOrder(owner, o.id, "book", { courier: "postex", trackingNumber: `UD000${run}` });
    await moveOrder(owner, o.id, "return", { reason: "Address not found", refused: false });
    expect(await db.customer.findUniqueOrThrow({ where: { phone: o.phone } })).toMatchObject({ refusalCount: 0, codBlocked: false });
  });
});

describe("unconfirmed orders", () => {
  it(`cancels orders older than ${ORDER_RULES.autoCancelHours} hours only once staff have tried to call`, async () => {
    const owner = await staff("OWNER");
    const called = await order(5, 1);
    const notCalled = await order(5, 1);
    const old = new Date(Date.now() - (ORDER_RULES.autoCancelHours + 1) * 3_600_000);
    await db.order.updateMany({ where: { id: { in: [called.id, notCalled.id] } }, data: { createdAt: old } });
    await logMissedCall(owner, called.id, "Phone off");

    await cancelUnconfirmed();
    const [a, b] = await Promise.all([called, notCalled].map((o) => db.order.findUniqueOrThrow({ where: { id: o.id }, include: { notes: true } })));
    expect(a.status).toBe("CANCELLED");
    expect(a.callAttempts).toBe(1);
    expect(a.notes[0].body).toMatch(/no answer \(attempt 1\)\. Phone off/);
    expect(await stockOf(called.variantId)).toBe(5);
    expect(b.status).toBe("NEW");
    expect(await stockOf(notCalled.variantId)).toBe(4);
    await expect(logMissedCall(owner, called.id)).rejects.toThrow(/no longer waiting/);
  });
});
