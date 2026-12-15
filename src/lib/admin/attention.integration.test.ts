import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "../db";
import { placeCodOrder, priceLines, totalsFor } from "../orders";
import { getStoreSettings } from "../settings";
import type { Staff } from "../staff/session";
import { soldOutBestsellers, stuckWithCourier } from "./attention";
import { ORDER_RULES } from "./order-flow";
import { moveOrder } from "./orders";

/** Dashboard attention counts against a real Postgres. Counts are compared before and after, as other data may exist. */

const run = randomBytes(4).toString("hex");
const made = { staff: [] as string[], products: [] as string[], phones: [] as string[], collection: null as string | null };
let categoryId = "";
let owner: Staff;
let bestsellers = "";

beforeAll(async () => {
  categoryId = (await db.category.create({ data: { line: "FASHION", slug: `at-${run}`, name: `Attention ${run}` } })).id;
  const u = await db.staffUser.create({ data: { email: `at-${run}@zivan.test`, name: "AT Owner", role: "OWNER", twoFactorEnabled: true } });
  made.staff.push(u.id);
  owner = { id: u.id, name: u.name, email: u.email, role: "OWNER", twoFactorEnabled: true };
  const existing = await db.collection.findUnique({ where: { slug: "bestsellers" } });
  if (existing) bestsellers = existing.id;
  else {
    bestsellers = (await db.collection.create({ data: { slug: "bestsellers", name: "Bestsellers", kind: "MANUAL" } })).id;
    made.collection = bestsellers;
  }
});

afterAll(async () => {
  await db.order.deleteMany({ where: { shipPhone: { in: made.phones } } });
  await db.address.deleteMany({ where: { phone: { in: made.phones } } });
  await db.customer.deleteMany({ where: { phone: { in: made.phones } } });
  await db.product.deleteMany({ where: { id: { in: made.products } } });
  if (made.collection) await db.collection.delete({ where: { id: made.collection } });
  await db.category.delete({ where: { id: categoryId } });
  await db.auditLog.deleteMany({ where: { staffId: { in: made.staff } } });
  await db.staffUser.deleteMany({ where: { id: { in: made.staff } } });
  await db.$disconnect();
});

async function piece(stock: number) {
  const slug = `at-${run}-${randomBytes(3).toString("hex")}`;
  const product = await db.product.create({
    data: { line: "FASHION", categoryId, slug, name: `Piece ${slug}`, status: "LIVE", variants: { create: { sku: slug.toUpperCase(), priceMinor: 100_000, stock, isDefault: true } } },
    include: { variants: true },
  });
  made.products.push(product.id);
  return product;
}

/** An order booked with the courier `daysAgo` days ago. */
async function bookedOrder(daysAgo: number) {
  const product = await piece(5);
  const phone = `+923${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
  made.phones.push(phone);
  const lines = [{ variantId: product.variants[0].id, quantity: 1 }];
  const total = totalsFor(await priceLines(lines), await getStoreSettings()).totalMinor;
  const placed = await placeCodOrder({ cartId: randomUUID(), lines, expectedTotalMinor: total, shopper: { name: "AT", phone, city: "Lahore", line1: "House 1", giftWrap: false } });
  await moveOrder(owner, placed.id, "confirm");
  await moveOrder(owner, placed.id, "pack");
  await moveOrder(owner, placed.id, "book", { courier: "postex", trackingNumber: `AT${randomBytes(3).toString("hex")}` });
  await db.shipment.updateMany({ where: { orderId: placed.id }, data: { bookedAt: new Date(Date.now() - daysAgo * 24 * 3_600_000) } });
  return placed.id;
}

describe("needs attention", () => {
  it("counts parcels with the courier longer than the rule allows, until they are delivered", async () => {
    const before = await stuckWithCourier();
    const stuck = await bookedOrder(ORDER_RULES.stuckWithCourierDays + 1);
    await bookedOrder(1); // booked yesterday: not stuck
    expect(await stuckWithCourier()).toBe(before + 1);
    await moveOrder(owner, stuck, "ship");
    expect(await stuckWithCourier()).toBe(before + 1); // on the way still counts
    await moveOrder(owner, stuck, "deliver");
    expect(await stuckWithCourier()).toBe(before);
  });

  it("counts live bestsellers with nothing left, not ones in stock or outside the collection", async () => {
    const before = await soldOutBestsellers();
    const soldOut = await piece(0);
    const inStock = await piece(3);
    const notBestseller = await piece(0);
    void notBestseller;
    await db.collectionProduct.createMany({ data: [{ collectionId: bestsellers, productId: soldOut.id }, { collectionId: bestsellers, productId: inStock.id }] });
    expect(await soldOutBestsellers()).toBe(before + 1);
    await db.variant.update({ where: { id: soldOut.variants[0].id }, data: { stock: 2 } });
    expect(await soldOutBestsellers()).toBe(before);
  });
});
