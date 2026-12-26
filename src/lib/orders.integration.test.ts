import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import {
  CheckoutError,
  holdStock,
  MAX_HELD_CHECKOUTS_PER_CLIENT,
  MAX_OPEN_ORDERS_PER_PHONE,
  orderToken,
  placeCodOrder,
  priceLines,
  releaseExpiredHolds,
  totalsFor,
  verifyOrderToken,
  type ShopperDetails,
} from "./orders";
import { getStoreSettings } from "./settings";

/**
 * Stock and order rules against a real Postgres. Every test makes its own product, so it never
 * depends on the demo catalog, and everything it creates is removed afterwards.
 */

const run = randomBytes(4).toString("hex");
const created = { products: [] as string[], phones: [] as string[] };
let categoryId = "";

beforeAll(async () => {
  const category = await db.category.create({ data: { line: "FASHION", slug: `it-${run}`, name: `Integration ${run}` } });
  categoryId = category.id;
});

afterAll(async () => {
  await db.stockReservation.deleteMany({ where: { variant: { productId: { in: created.products } } } });
  await db.order.deleteMany({ where: { shipPhone: { in: created.phones } } });
  await db.address.deleteMany({ where: { phone: { in: created.phones } } });
  await db.customer.deleteMany({ where: { phone: { in: created.phones } } });
  await db.product.deleteMany({ where: { id: { in: created.products } } });
  await db.category.delete({ where: { id: categoryId } });
  await db.$disconnect();
});

/** A live product with one variant at Rs 1,000. */
async function piece(stock: number, status: "LIVE" | "DRAFT" = "LIVE") {
  const slug = `it-${run}-${randomBytes(3).toString("hex")}`;
  const product = await db.product.create({
    data: {
      line: "FASHION",
      categoryId,
      slug,
      name: `Test piece ${slug}`,
      status,
      variants: { create: { sku: slug.toUpperCase(), priceMinor: 100_000, stock, isDefault: true } },
    },
    include: { variants: true },
  });
  created.products.push(product.id);
  return product.variants[0];
}

/** A fresh Pakistani mobile in E.164, unique to this run. */
function phone() {
  const p = `+923${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
  created.phones.push(p);
  return p;
}

const shopper = (p: string): ShopperDetails => ({ name: "Test Shopper", phone: p, city: "Lahore", line1: "House 1, Street 2", giftWrap: false });

async function expectedTotal(lines: { variantId: string; quantity: number }[]) {
  return totalsFor(await priceLines(lines), await getStoreSettings()).totalMinor;
}

const variantRow = (id: string) => db.variant.findUniqueOrThrow({ where: { id }, select: { stock: true, reserved: true } });

describe("pieces in several options", () => {
  it("prices and names each option as itself: size, colour, or both", async () => {
    const make = async (options: { size?: string; colour?: string; priceMinor: number }[]) => {
      const slug = `it-${run}-${randomBytes(3).toString("hex")}`;
      const p = await db.product.create({
        data: {
          line: "FASHION", categoryId, slug, name: slug, status: "LIVE",
          variants: { create: options.map((o, i) => ({ ...o, sku: `${slug}-${i}`.toUpperCase(), stock: 5, sortOrder: i, isDefault: i === 0 })) },
        },
        include: { variants: { orderBy: { sortOrder: "asc" } } },
      });
      created.products.push(p.id);
      return (await priceLines(p.variants.map((v) => ({ variantId: v.id, quantity: 1 })))).map((l) => [l.variantLabel, l.priceMinor]);
    };
    expect(await make([{ size: "7", priceMinor: 100_000 }, { size: "8", priceMinor: 120_000 }])).toEqual([["Size 7", 100_000], ["Size 8", 120_000]]);
    expect(await make([{ colour: "Gold", priceMinor: 100_000 }, { colour: "Silver", priceMinor: 90_000 }])).toEqual([["Gold", 100_000], ["Silver", 90_000]]);
    expect(await make([{ size: "7", colour: "Gold", priceMinor: 100_000 }, { size: "7", colour: "Silver", priceMinor: 100_000 }])).toEqual([["Size 7, Gold", 100_000], ["Size 7, Silver", 100_000]]);
    expect(await make([{ size: "7", colour: "Gold", priceMinor: 100_000 }])).toEqual([[null, 100_000]]);
  });
});

describe("placing orders", () => {
  it("sells the last piece to exactly one of two shoppers who order at the same moment", async () => {
    const v = await piece(1);
    const lines = [{ variantId: v.id, quantity: 1 }];
    const total = await expectedTotal(lines);

    const results = await Promise.allSettled([
      placeCodOrder({ cartId: randomUUID(), lines, expectedTotalMinor: total, shopper: shopper(phone()) }),
      placeCodOrder({ cartId: randomUUID(), lines, expectedTotalMinor: total, shopper: shopper(phone()) }),
    ]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const failure = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(failure.reason).toBeInstanceOf(CheckoutError);
    expect(failure.reason.code).toBe("unavailable");
    expect(await variantRow(v.id)).toEqual({ stock: 0, reserved: 0 });
  });

  it("saves a frozen copy of names and prices that later product edits do not change", async () => {
    const v = await piece(5);
    const lines = [{ variantId: v.id, quantity: 2 }];
    const order = await placeCodOrder({ cartId: randomUUID(), lines, expectedTotalMinor: await expectedTotal(lines), shopper: shopper(phone()) });

    await db.variant.update({ where: { id: v.id }, data: { priceMinor: 999_900 } });
    await db.product.update({ where: { id: v.productId }, data: { name: "Renamed" } });

    const saved = await db.order.findUniqueOrThrow({ where: { id: order.id }, include: { items: true, payments: true, history: true } });
    expect(saved.items[0]).toMatchObject({ name: expect.stringMatching(/^Test piece/), unitPriceMinor: 100_000, quantity: 2, lineTotalMinor: 200_000 });
    expect(saved.subtotalMinor).toBe(200_000);
    expect(saved.totalMinor).toBe(saved.subtotalMinor + saved.shippingMinor);
    expect(saved.payments).toMatchObject([{ method: "COD", status: "PENDING", amountMinor: saved.totalMinor }]);
    expect(saved.history).toMatchObject([{ to: "NEW", actor: "customer" }]);
    expect(saved.number).toBeGreaterThanOrEqual(10001);
    expect((await variantRow(v.id)).stock).toBe(3);
  });

  it("returns the same order when the same checkout is submitted twice", async () => {
    const v = await piece(5);
    const lines = [{ variantId: v.id, quantity: 1 }];
    const input = { cartId: randomUUID(), lines, expectedTotalMinor: await expectedTotal(lines), shopper: shopper(phone()) };

    const [a, b] = await Promise.all([placeCodOrder(input), placeCodOrder(input)]);
    expect(a.id).toBe(b.id);
    expect([a.duplicate, b.duplicate].sort()).toEqual([false, true]);
    expect((await variantRow(v.id)).stock).toBe(4);
  });

  it("refuses, and changes nothing, when the total the shopper saw is out of date", async () => {
    const v = await piece(5);
    const lines = [{ variantId: v.id, quantity: 1 }];
    const total = await expectedTotal(lines);
    await expect(placeCodOrder({ cartId: randomUUID(), lines, expectedTotalMinor: total - 100, shopper: shopper(phone()) })).rejects.toMatchObject({
      code: "price-changed",
    });
    expect(await variantRow(v.id)).toEqual({ stock: 5, reserved: 0 });
  });

  it("refuses cash on delivery for a blocked number and rolls the stock back", async () => {
    const v = await piece(5);
    const p = phone();
    await db.customer.create({ data: { phone: p, name: "Blocked", codBlocked: true } });
    const lines = [{ variantId: v.id, quantity: 1 }];
    await expect(placeCodOrder({ cartId: randomUUID(), lines, expectedTotalMinor: await expectedTotal(lines), shopper: shopper(p) })).rejects.toMatchObject({
      code: "cod-blocked",
    });
    expect(await variantRow(v.id)).toEqual({ stock: 5, reserved: 0 });
  });

  it(`stops at ${MAX_OPEN_ORDERS_PER_PHONE} unconfirmed orders a day from one number`, async () => {
    const v = await piece(10);
    const p = phone();
    const lines = [{ variantId: v.id, quantity: 1 }];
    const total = await expectedTotal(lines);
    for (let i = 0; i < MAX_OPEN_ORDERS_PER_PHONE; i++) {
      await placeCodOrder({ cartId: randomUUID(), lines, expectedTotalMinor: total, shopper: shopper(p) });
    }
    await expect(placeCodOrder({ cartId: randomUUID(), lines, expectedTotalMinor: total, shopper: shopper(p) })).rejects.toMatchObject({
      code: "too-many-open",
    });
    expect((await variantRow(v.id)).stock).toBe(10 - MAX_OPEN_ORDERS_PER_PHONE);
  });

  it("will not sell a piece that is not live", async () => {
    const v = await piece(5, "DRAFT");
    const lines = [{ variantId: v.id, quantity: 1 }];
    expect(await priceLines(lines)).toEqual([]);
    await expect(placeCodOrder({ cartId: randomUUID(), lines, expectedTotalMinor: 0, shopper: shopper(phone()) })).rejects.toMatchObject({
      code: "unavailable",
    });
  });
});

describe("holding stock during checkout", () => {
  it("holds what is free, reports the rest, and lets the holder buy it", async () => {
    const v = await piece(3);
    const a = randomUUID();
    const b = randomUUID();

    expect((await holdStock(a, [{ variantId: v.id, quantity: 2 }])).short).toEqual([]);
    const second = await holdStock(b, [{ variantId: v.id, quantity: 2 }]);
    expect(second.short).toEqual([{ variantId: v.id, held: 1 }]);
    expect(await variantRow(v.id)).toEqual({ stock: 3, reserved: 3 });

    // B wants 2 but only its own 1 is free for it: refused, and B keeps its hold.
    const lines = [{ variantId: v.id, quantity: 2 }];
    const total = await expectedTotal(lines);
    await expect(placeCodOrder({ cartId: b, lines, expectedTotalMinor: total, shopper: shopper(phone()) })).rejects.toMatchObject({ code: "unavailable" });

    // A buys the 2 it holds.
    await placeCodOrder({ cartId: a, lines, expectedTotalMinor: total, shopper: shopper(phone()) });
    expect(await variantRow(v.id)).toEqual({ stock: 1, reserved: 1 });
  });

  it("replaces a checkout's earlier hold instead of adding to it", async () => {
    const v = await piece(5);
    const cart = randomUUID();
    await holdStock(cart, [{ variantId: v.id, quantity: 3 }]);
    await holdStock(cart, [{ variantId: v.id, quantity: 1 }]);
    expect((await variantRow(v.id)).reserved).toBe(1);
    expect(await db.stockReservation.count({ where: { cartId: cart } })).toBe(1);
  });

  it("never holds a piece that is not live", async () => {
    const v = await piece(5, "DRAFT");
    const hold = await holdStock(randomUUID(), [{ variantId: v.id, quantity: 1 }]);
    expect(hold.short).toEqual([{ variantId: v.id, held: 0 }]);
    expect((await variantRow(v.id)).reserved).toBe(0);
  });

  it("returns expired holds to stock", async () => {
    const v = await piece(4);
    const cart = randomUUID();
    await holdStock(cart, [{ variantId: v.id, quantity: 2 }]);
    await db.stockReservation.updateMany({ where: { cartId: cart }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await releaseExpiredHolds();
    expect(await variantRow(v.id)).toEqual({ stock: 4, reserved: 0 });
    expect(await db.stockReservation.count({ where: { cartId: cart } })).toBe(0);
  });

  it(`gives one visitor holds for at most ${MAX_HELD_CHECKOUTS_PER_CLIENT} checkouts at once`, async () => {
    const v = await piece(20);
    const client = `it-client-${run}`;
    for (let i = 0; i < MAX_HELD_CHECKOUTS_PER_CLIENT; i++) {
      expect((await holdStock(randomUUID(), [{ variantId: v.id, quantity: 1 }], client)).limited).toBe(false);
    }
    const extra = await holdStock(randomUUID(), [{ variantId: v.id, quantity: 1 }], client);
    expect(extra.limited).toBe(true);
    expect((await variantRow(v.id)).reserved).toBe(MAX_HELD_CHECKOUTS_PER_CLIENT);
    // Another visitor is unaffected.
    expect((await holdStock(randomUUID(), [{ variantId: v.id, quantity: 1 }], `${client}-other`)).limited).toBe(false);
  });
});

describe("private order links", () => {
  it("accept only the signature made for that order", () => {
    const token = orderToken("cm0order123");
    expect(verifyOrderToken(token)).toBe("cm0order123");
    expect(verifyOrderToken(token.replace(/.$/, (c) => (c === "A" ? "B" : "A")))).toBeNull();
    expect(verifyOrderToken(`cm0other.${token.split(".")[1]}`)).toBeNull();
    expect(verifyOrderToken("no-dot")).toBeNull();
    expect(verifyOrderToken("a".repeat(200) + ".x")).toBeNull();
    expect(verifyOrderToken("../etc.passwd%00")).toBeNull();
  });
});
