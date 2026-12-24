import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { discountsFor, getAutomaticSales, salesFor, usedCount } from "./discount-offers";
import { DISCOUNT_LIMITS, type DiscountInput } from "./discounts";
import { CheckoutError, placeCodOrder, priceLines, totalsFor, type ShopperDetails } from "./orders";
import { getStoreSettings } from "./settings";
import { archiveDiscount, createDiscount, deleteDiscount, DiscountError, updateDiscount } from "./admin/discounts";
import { deleteCollection, CollectionError } from "./admin/collections";
import type { Staff } from "./staff/session";

/**
 * Discounts against a real Postgres: use limits under concurrent orders, per-customer rules,
 * cancelled orders giving a use back, and what the order saves. Every discount here is a code or
 * covers only this run's own collection, so other tests' totals never change.
 */

const run = randomBytes(4).toString("hex").toUpperCase();
const created = { products: [] as string[], phones: [] as string[], discounts: [] as string[], collections: [] as string[] };
let categoryId = "";
let staff: Staff;

beforeAll(async () => {
  const category = await db.category.create({ data: { line: "FASHION", slug: `it-disc-${run.toLowerCase()}`, name: `Discounts ${run}` } });
  categoryId = category.id;
  const s = await db.staffUser.create({ data: { email: `disc-${run.toLowerCase()}@zivan.test`, name: "Discount tester", role: "MANAGER" } });
  staff = { id: s.id, email: s.email, name: s.name, role: "MANAGER", twoFactorEnabled: true };
});

afterAll(async () => {
  await db.discountRedemption.deleteMany({ where: { discountId: { in: created.discounts } } });
  await db.order.deleteMany({ where: { shipPhone: { in: created.phones } } });
  await db.discount.deleteMany({ where: { id: { in: created.discounts } } });
  await db.collection.deleteMany({ where: { id: { in: created.collections } } });
  await db.stockReservation.deleteMany({ where: { variant: { productId: { in: created.products } } } });
  await db.address.deleteMany({ where: { phone: { in: created.phones } } });
  await db.customer.deleteMany({ where: { phone: { in: created.phones } } });
  await db.product.deleteMany({ where: { id: { in: created.products } } });
  await db.category.delete({ where: { id: categoryId } });
  await db.auditLog.deleteMany({ where: { staffId: staff.id } });
  await db.staffUser.delete({ where: { id: staff.id } });
  await db.$disconnect();
});

/** A live piece at Rs 1,000. */
async function piece(stock = 10) {
  const slug = `it-disc-${randomBytes(3).toString("hex")}`;
  const product = await db.product.create({
    data: { line: "FASHION", categoryId, slug, name: `Disc piece ${slug}`, status: "LIVE", variants: { create: { sku: slug.toUpperCase(), priceMinor: 100_000, stock, isDefault: true } } },
    include: { variants: true },
  });
  created.products.push(product.id);
  return product;
}

function phone() {
  const p = `+923${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
  created.phones.push(p);
  return p;
}

const shopper = (p: string): ShopperDetails => ({ name: "Disc Shopper", phone: p, city: "Lahore", line1: "House 1, Street 2", giftWrap: false });

let n = 0;
function input(over: Partial<DiscountInput> = {}): DiscountInput {
  n += 1;
  return {
    name: `E2E it ${run} ${n}`,
    code: `IT${run}${n}`,
    kind: "PERCENT",
    value: 10_00,
    line: null,
    collectionId: null,
    minSubtotalMinor: null,
    maxDiscountMinor: null,
    minQuantity: null,
    firstOrderOnly: false,
    oncePerCustomer: false,
    startsAt: null,
    endsAt: null,
    usageLimit: null,
    isActive: true,
    ...over,
  };
}

async function discount(over: Partial<DiscountInput> = {}) {
  const d = await createDiscount(staff, input(over));
  created.discounts.push(d.id);
  return d;
}

/** What checkout shows for a bag and code, as the browser works it out. */
async function quoteTotal(lines: { variantId: string; quantity: number }[], code: string | null, p?: string) {
  const priced = await priceLines(lines);
  const { discounts, codeError } = await discountsFor(db, priced, { code, phone: p });
  if (codeError) throw new Error(codeError);
  return totalsFor(priced, await getStoreSettings(), "Lahore", discounts);
}

async function order(lines: { variantId: string; quantity: number }[], code: string | null, p = phone()) {
  const t = await quoteTotal(lines, code, p);
  return placeCodOrder({ cartId: randomUUID(), lines, expectedTotalMinor: t.totalMinor, shopper: shopper(p), code });
}

describe("orders with a code", () => {
  it("saves the discount, the code and a redemption", async () => {
    const p = await piece();
    const d = await discount({ value: 25_00 });
    const lines = [{ variantId: p.variants[0].id, quantity: 2 }];
    const placed = await order(lines, d.code!.toLowerCase());
    const saved = await db.order.findUniqueOrThrow({ where: { id: placed.id }, include: { redemption: true } });
    expect(saved).toMatchObject({ subtotalMinor: 200_000, discountMinor: 50_000, discountCode: d.code, discountName: d.name });
    expect(saved.totalMinor).toBe(saved.subtotalMinor - saved.discountMinor + saved.shippingMinor);
    expect(saved.redemption).toMatchObject({ discountId: d.id, amountMinor: 50_000, phone: saved.shipPhone });
  });

  it("gives the last use to exactly one of two orders placed at the same moment", async () => {
    const p = await piece();
    const d = await discount({ usageLimit: 1 });
    const lines = [{ variantId: p.variants[0].id, quantity: 1 }];
    const a = phone();
    const b = phone();
    const [ta, tb] = await Promise.all([quoteTotal(lines, d.code, a), quoteTotal(lines, d.code, b)]);
    const results = await Promise.allSettled([
      placeCodOrder({ cartId: randomUUID(), lines, expectedTotalMinor: ta.totalMinor, shopper: shopper(a), code: d.code }),
      placeCodOrder({ cartId: randomUUID(), lines, expectedTotalMinor: tb.totalMinor, shopper: shopper(b), code: d.code }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(failed.reason).toBeInstanceOf(CheckoutError);
    expect(failed.reason.code).toBe("discount");
    expect(failed.reason.message).toBe("This code has been used up.");
    expect(await usedCount(db, d.id)).toBe(1);
    // The refused order took no stock.
    expect((await db.variant.findUniqueOrThrow({ where: { id: p.variants[0].id } })).stock).toBe(9);
  });

  it("gives a use back when the order is cancelled", async () => {
    const p = await piece();
    const d = await discount({ usageLimit: 1 });
    const lines = [{ variantId: p.variants[0].id, quantity: 1 }];
    const first = await order(lines, d.code);
    await expect(order(lines, d.code)).rejects.toThrow("This code has been used up.");
    await db.order.update({ where: { id: first.id }, data: { status: "CANCELLED" } });
    await expect(order(lines, d.code)).resolves.toBeTruthy();
  });

  it("keeps once-per-customer and first-order codes to one use per mobile number", async () => {
    const p = await piece();
    const lines = [{ variantId: p.variants[0].id, quantity: 1 }];
    const once = await discount({ oncePerCustomer: true });
    const me = phone();
    await order(lines, once.code, me);
    await expect(order(lines, once.code, me)).rejects.toThrow("already been used with this mobile number");
    await expect(order(lines, once.code)).resolves.toBeTruthy(); // someone else

    const welcome = await discount({ firstOrderOnly: true });
    await expect(order(lines, welcome.code, me)).rejects.toThrow("first order only");
    await expect(order(lines, welcome.code)).resolves.toBeTruthy();
  });

  it("refuses unknown, paused, scheduled and ended codes without placing anything", async () => {
    const p = await piece();
    const lines = [{ variantId: p.variants[0].id, quantity: 1 }];
    const plain = await quoteTotal(lines, null);
    const place = (code: string) => placeCodOrder({ cartId: randomUUID(), lines, expectedTotalMinor: plain.totalMinor, shopper: shopper(phone()), code });
    await expect(place("NOPE-" + run)).rejects.toThrow("We do not recognise that code");
    await expect(place("bad code!")).rejects.toThrow("We do not recognise that code");
    const paused = await discount({ isActive: false });
    await expect(place(paused.code!)).rejects.toThrow("no longer active");
    const later = await discount({ startsAt: new Date(Date.now() + 86_400_000) });
    await expect(place(later.code!)).rejects.toThrow("starts on");
    const ended = await discount({ startsAt: new Date(Date.now() - 2 * 86_400_000), endsAt: new Date(Date.now() - 60_000) });
    await expect(place(ended.code!)).rejects.toThrow("has ended");
    expect((await db.variant.findUniqueOrThrow({ where: { id: p.variants[0].id } })).stock).toBe(10);
  });

  it("refuses a code that does not fit the bag, and a total that leaves the code out", async () => {
    const p = await piece();
    const lines = [{ variantId: p.variants[0].id, quantity: 1 }];
    const big = await discount({ minSubtotalMinor: 500_000 });
    const plain = await quoteTotal(lines, null);
    await expect(placeCodOrder({ cartId: randomUUID(), lines, expectedTotalMinor: plain.totalMinor, shopper: shopper(phone()), code: big.code })).rejects.toThrow("Spend Rs 5,000 or more");

    const ten = await discount();
    // The browser showed the full price but sent the code (or the other way round): nothing is placed.
    await expect(placeCodOrder({ cartId: randomUUID(), lines, expectedTotalMinor: plain.totalMinor, shopper: shopper(phone()), code: ten.code })).rejects.toMatchObject({ code: "price-changed" });
  });

  it("waives the delivery fee with a free-delivery code", async () => {
    const p = await piece();
    const d = await discount({ kind: "FREE_SHIPPING", value: 0 });
    const placed = await order([{ variantId: p.variants[0].id, quantity: 1 }], d.code);
    const saved = await db.order.findUniqueOrThrow({ where: { id: placed.id }, include: { redemption: true } });
    const fee = (await quoteTotal([{ variantId: p.variants[0].id, quantity: 1 }], null)).shippingMinor;
    expect(fee).toBeGreaterThan(0);
    expect(saved).toMatchObject({ discountMinor: 0, shippingMinor: 0, totalMinor: 100_000, discountName: d.name });
    expect(saved.redemption?.amountMinor).toBe(fee);
  });
});

describe("automatic sales and sets", () => {
  it("prices a set from a collection and keeps the best saving", async () => {
    const [a, b, outside] = [await piece(), await piece(), await piece()];
    const coll = await db.collection.create({ data: { name: `It ${run}`, slug: `it-disc-${run.toLowerCase()}`, kind: "MANUAL", products: { create: [{ productId: a.id, sortOrder: 0 }, { productId: b.id, sortOrder: 1 }] } } });
    created.collections.push(coll.id);
    const set = await discount({ code: null, kind: "BUNDLE", value: 2_400_00, minQuantity: 3, collectionId: coll.id });

    const lines = [
      { variantId: a.variants[0].id, quantity: 2 },
      { variantId: b.variants[0].id, quantity: 1 },
      { variantId: outside.variants[0].id, quantity: 1 },
    ];
    const t = await quoteTotal(lines, null);
    expect(t.applied?.discount.id).toBe(set.id);
    expect(t.discountMinor).toBe(60_000); // three covered Rs 1,000 pieces for Rs 2,400; not the fourth

    // Two covered pieces are not a set.
    const short = await quoteTotal([{ variantId: a.variants[0].id, quantity: 2 }], null);
    expect(short.applied).toBeNull();

    // A weaker code loses to the sale; the order records the sale.
    const weak = await discount({ value: 5_00 });
    const withCode = await quoteTotal(lines, weak.code);
    expect(withCode.applied?.discount.id).toBe(set.id);
    expect(withCode.codeOutdone).toBe(true);
    const placed = await order(lines, weak.code);
    const saved = await db.order.findUniqueOrThrow({ where: { id: placed.id }, include: { redemption: true } });
    expect(saved).toMatchObject({ discountMinor: 60_000, discountCode: null, discountName: set.name });
    expect(saved.redemption?.discountId).toBe(set.id);

    // Product pages show the sale on covered pieces only.
    const sales = await getAutomaticSales();
    const piecePage = (id: string) => ({ id, line: "fashion" as const, category: `it-disc-${run.toLowerCase()}`, priceMinor: 100_000, stock: 5 });
    expect(salesFor(sales, piecePage(a.id)).map((s) => s.name)).toContain(set.name);
    expect(salesFor(sales, piecePage(outside.id)).map((s) => s.name)).not.toContain(set.name);

    // The collection cannot be deleted while a discount covers it.
    await expect(deleteCollection(staff, coll.id)).rejects.toBeInstanceOf(CollectionError);
    await archiveDiscount(staff, set.id, true);
    expect((await quoteTotal(lines, null)).applied).toBeNull();
  });
});

describe("the dashboard's writes", () => {
  it("refuses a taken code, a stale edit and changing a used code", async () => {
    const d = await discount();
    await expect(createDiscount(staff, input({ code: d.code }))).rejects.toMatchObject({ fields: { code: expect.stringContaining("already uses") } });

    const fresh = await db.discount.findUniqueOrThrow({ where: { id: d.id } });
    await updateDiscount(staff, d.id, input({ code: d.code, name: "Renamed" }), fresh.updatedAt.toISOString());
    await expect(updateDiscount(staff, d.id, input({ code: d.code }), fresh.updatedAt.toISOString())).rejects.toThrow("Someone else saved");

    const p = await piece();
    await order([{ variantId: p.variants[0].id, quantity: 1 }], d.code);
    const now = await db.discount.findUniqueOrThrow({ where: { id: d.id } });
    await expect(updateDiscount(staff, d.id, input({ code: `NEW${run}` }), now.updatedAt.toISOString())).rejects.toBeInstanceOf(DiscountError);
    await expect(deleteDiscount(staff, d.id)).rejects.toThrow("Archive it instead");

    await archiveDiscount(staff, d.id, true);
    const archived = await db.discount.findUniqueOrThrow({ where: { id: d.id } });
    expect(archived).toMatchObject({ isActive: false });
    expect(archived.archivedAt).not.toBeNull();
    await expect(updateDiscount(staff, d.id, input({ code: d.code }), archived.updatedAt.toISOString())).rejects.toThrow("archived");
    await archiveDiscount(staff, d.id, false);
    expect(await db.discount.findUniqueOrThrow({ where: { id: d.id } })).toMatchObject({ archivedAt: null, isActive: false });

    const logged = await db.auditLog.findMany({ where: { entityId: d.id }, select: { action: true } });
    expect(logged.map((l) => l.action)).toEqual(expect.arrayContaining(["discount.create", "discount.update", "discount.archive", "discount.restore"]));
  });

  it("deletes a discount no order has used", async () => {
    const d = await discount();
    await deleteDiscount(staff, d.id);
    expect(await db.discount.findUnique({ where: { id: d.id } })).toBeNull();
  });

  it("stores codes upper case only (database check)", async () => {
    await expect(db.discount.create({ data: { name: "E2E lower", code: "lower1", kind: "PERCENT", value: 100 } })).rejects.toThrow();
    await expect(db.discount.create({ data: { name: "E2E negative", code: `NEG${run}`, kind: "FIXED_AMOUNT", value: -1 } })).rejects.toThrow();
  });
});

describe("automatic sales switched on at once", () => {
  it("are capped, so checkout never leaves one out; a switched-off one can still be saved", async () => {
    const on = await db.discount.count({ where: { code: null, isActive: true, archivedAt: null } });
    const extra: string[] = [];
    try {
      // Silver only: the pieces other tests here price are Fashion, so these change nothing for them.
      for (let i = on; i < DISCOUNT_LIMITS.maxAutomatic; i++) extra.push((await createDiscount(staff, input({ code: null, value: 1_00, line: "SILVER" }))).id);
      await expect(createDiscount(staff, input({ code: null, value: 1_00, line: "SILVER" }))).rejects.toThrow(/Up to 20 automatic sales/);
      extra.push((await createDiscount(staff, input({ code: null, value: 1_00, line: "SILVER", isActive: false }))).id);
    } finally {
      await db.discount.deleteMany({ where: { id: { in: extra } } });
    }
  });
});
