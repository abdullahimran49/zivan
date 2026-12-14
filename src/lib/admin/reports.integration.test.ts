import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "../db";
import { parsePeriod } from "./report-period";
import { collectDailySummary } from "./daily-summary";
import { EVENT_RETENTION_DAYS } from "../analytics/events";
import { pruneEvents } from "../analytics/record";
import { codOperations, inventory, neverSold, productInterest, productPerformance, salesBreakdown, salesSeries, summary } from "./reports";

/**
 * Reports against a real Postgres. The fixture is a week in March 2024 that no other test or seed
 * touches, with orders placed right at the Pakistan-time day boundaries. Reports that cover all data
 * (stock, cash pending) are checked as before/after differences.
 */

const run = randomBytes(4).toString("hex");
const made = { products: [] as string[], customers: [] as string[], categories: [] as string[] };
const { period } = parsePeriod({ period: "custom", from: "2024-03-01", to: "2024-03-07" }, new Date("2024-03-20T12:00:00Z"));

type Piece = { productId: string; variantId: string; line: "SILVER" | "FASHION"; name: string };
const pieces: Record<"FA" | "FB" | "FD" | "FN" | "S1", Piece> = {} as never;
let customerId = "";

async function product(key: keyof typeof pieces, line: "SILVER" | "FASHION", stock: number, cost: number | null) {
  const slug = `rp-${run}-${key.toLowerCase()}`;
  const p = await db.product.create({
    data: {
      line,
      categoryId: made.categories[line === "SILVER" ? 0 : 1],
      slug,
      name: `Report ${key} ${run}`,
      status: "LIVE",
      variants: { create: { sku: slug.toUpperCase(), priceMinor: 100_000, costMinor: cost, stock, isDefault: true } },
    },
    include: { variants: true },
  });
  made.products.push(p.id);
  pieces[key] = { productId: p.id, variantId: p.variants[0].id, line, name: p.name };
}

type Line = { piece: Piece; qty: number; price: number; cost?: number };
async function order(at: string, status: "NEW" | "DELIVERED" | "CASH_RECEIVED" | "RETURNED_TO_ORIGIN" | "CANCELLED", lines: Line[], extra: { city?: string; courier?: string; bookedHours?: number; fee?: number; confirmed?: boolean } = {}) {
  const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const createdAt = new Date(at);
  return db.order.create({
    data: {
      customerId,
      status,
      createdAt,
      shipName: "Report",
      shipPhone: "+923000000000",
      shipLine1: "x",
      shipCity: extra.city ?? "Lahore",
      subtotalMinor: subtotal,
      shippingMinor: 25_000,
      totalMinor: subtotal + 25_000,
      items: {
        create: lines.map((l) => ({
          productId: l.piece.productId,
          variantId: l.piece.variantId,
          sku: "X",
          name: l.piece.name,
          line: l.piece.line,
          unitPriceMinor: l.price,
          unitCostMinor: l.cost ?? null,
          quantity: l.qty,
          lineTotalMinor: l.price * l.qty,
        })),
      },
      payments: { create: { method: "COD", amountMinor: subtotal + 25_000 } },
      history: { create: [{ to: "NEW", actor: "customer", createdAt }, ...(extra.confirmed ? [{ from: "NEW" as const, to: "CONFIRMED" as const, actor: "system", createdAt }] : [])] },
      ...(extra.courier
        ? {
            shipments: {
              create: {
                courier: extra.courier,
                trackingNumber: `T${randomBytes(3).toString("hex")}`,
                bookedAt: new Date(createdAt.getTime() + (extra.bookedHours ?? 0) * 3_600_000),
                feeMinor: extra.fee ?? null,
                returnedAt: status === "RETURNED_TO_ORIGIN" ? new Date(createdAt.getTime() + 72 * 3_600_000) : null,
                deliveredAt: status === "DELIVERED" || status === "CASH_RECEIVED" ? new Date(createdAt.getTime() + 48 * 3_600_000) : null,
              },
            },
          }
        : {}),
    },
  });
}

beforeAll(async () => {
  for (const line of ["SILVER", "FASHION"] as const) {
    made.categories.push((await db.category.create({ data: { line, slug: `rp-${run}-${line.toLowerCase()}`, name: `Report ${line} ${run}` } })).id);
  }
  customerId = (await db.customer.create({ data: { phone: `+923${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}` } })).id;
  made.customers.push(customerId);
  await product("FA", "FASHION", 8, 40_000);
  await product("FB", "FASHION", 5, null);
  await product("FD", "FASHION", 5, null);
  await product("FN", "FASHION", 5, null);
  await product("S1", "SILVER", 5, null);
  const { FA, FB, FD, S1 } = pieces;

  // A: 00:10 on 1 March in Karachi (still 29 Feb in UTC). Inside the period. Paid out.
  await order("2024-02-29T19:10:00Z", "CASH_RECEIVED", [{ piece: FA, qty: 2, price: 100_000, cost: 40_000 }], { city: "Lahore", courier: "postex", bookedHours: 5, confirmed: true });
  // B: 23:50 on 29 Feb in Karachi: the previous period. Delivered.
  await order("2024-02-29T18:50:00Z", "DELIVERED", [{ piece: S1, qty: 1, price: 500_000 }]);
  // C: 3 March, mixed lines, refused and returned.
  await order("2024-03-03T07:00:00Z", "RETURNED_TO_ORIGIN", [{ piece: S1, qty: 1, price: 300_000 }, { piece: FB, qty: 1, price: 100_000 }], { city: "Karachi", courier: "leopards", bookedHours: 10, fee: 20_000, confirmed: true });
  // D: cancelled. Never counts as sales.
  await order("2024-03-04T07:00:00Z", "CANCELLED", [{ piece: FD, qty: 1, price: 150_000 }]);
  // E: 23:59 on 7 March in Karachi: the last minute of the period. Still waiting.
  await order("2024-03-07T18:59:00Z", "NEW", [{ piece: S1, qty: 1, price: 200_000 }]);
  // F: midnight starting 8 March in Karachi: outside.
  await order("2024-03-07T19:00:00Z", "DELIVERED", [{ piece: S1, qty: 9, price: 900_000 }]);
});

afterAll(async () => {
  await db.event.deleteMany({ where: { sessionId: { startsWith: `rp-${run}` } } });
  await db.order.deleteMany({ where: { customerId: { in: made.customers } } });
  await db.customer.deleteMany({ where: { id: { in: made.customers } } });
  await db.product.deleteMany({ where: { id: { in: made.products } } });
  await db.category.deleteMany({ where: { id: { in: made.categories } } });
  await db.$disconnect();
});

describe("headline numbers", () => {
  it("counts sales by Pakistan day, without cancelled orders, and keeps returns out of delivered", async () => {
    const { current, previous } = await summary(period, null);
    expect(current).toMatchObject({ orders: 3, sales: 800_000, units: 5, delivered: 200_000, returned: 1, cancelled: 1, discount: 0, aov: 266_667 });
    expect(previous).toMatchObject({ orders: 1, sales: 500_000, delivered: 500_000 });
  });

  it("counts only the chosen line's pieces", async () => {
    expect((await summary(period, "SILVER")).current).toMatchObject({ orders: 2, sales: 500_000, units: 2, delivered: 0, returned: 1, cancelled: 0 });
    expect((await summary(period, "FASHION")).current).toMatchObject({ orders: 2, sales: 300_000, units: 3, delivered: 200_000, cancelled: 1 });
  });
});

describe("visitors", () => {
  it("counts distinct sessions that viewed a page, and conversion as orders per 100 visitors", async () => {
    const at = new Date("2024-03-02T07:00:00Z");
    await db.event.createMany({
      data: [1, 2, 3, 4, 4, 4].map((s) => ({ sessionId: `rp-${run}-${s}`, type: "page_view", createdAt: at })).concat([{ sessionId: `rp-${run}-9`, type: "add_to_cart", createdAt: at }]),
    });
    const { current, previous } = await summary(period, null);
    expect(current).toMatchObject({ visitors: 4, conversion: 75 });
    expect(previous).toMatchObject({ visitors: 0, conversion: null });
  });

  it("ranks pieces by visitors who opened them, against adds to bag and units sold", async () => {
    const at = new Date("2024-03-05T07:00:00Z");
    const { FA, FN, FD } = pieces;
    const ev = (s: string, type: string, p: Piece) => ({ sessionId: `rp-${run}-${s}`, type, productId: p.productId, createdAt: at });
    await db.event.createMany({
      data: [
        ev("v1", "product_view", FA), ev("v1", "product_view", FA), ev("v2", "product_view", FA), ev("v3", "product_view", FA), ev("v1", "add_to_cart", FA),
        ev("v1", "product_view", FN), ev("v2", "product_view", FN), ev("v2", "add_to_cart", FN), ev("v2", "add_to_cart", FN),
        ev("v4", "product_view", FD),
        // Outside the period: ignored.
        { ...ev("v5", "product_view", FN), createdAt: new Date("2024-03-07T19:00:00Z") },
      ],
    });
    // v1 and v3 placed order A (2 x FA); v3's link is outside the period, so only v1 counts as a buyer.
    const orderA = await db.order.findFirstOrThrow({ where: { customerId, createdAt: new Date("2024-02-29T19:10:00Z") } });
    await db.event.createMany({
      data: [
        { sessionId: `rp-${run}-v1`, type: "order_placed", orderId: orderA.id, createdAt: at },
        { sessionId: `rp-${run}-v3`, type: "order_placed", orderId: orderA.id, createdAt: new Date("2024-03-08T07:00:00Z") },
      ],
    });
    const mine = (await productInterest(period, null, 100)).filter((r) => [FA, FN, FD].some((p) => p.productId === r.productId));
    expect(mine.map((r) => [r.name, r.viewers, r.adds, r.buyers, r.boughtPct, r.sold])).toEqual([
      [FA.name, 3, 1, 1, 33, 2],
      [FN.name, 2, 1, 0, 0, 0],
      [FD.name, 1, 0, 0, 0, 0], // its only order was cancelled
    ]);
    expect((await productInterest(period, "SILVER", 100)).some((r) => r.productId === FA.productId)).toBe(false);
  });

  it("deletes visit-log events past the retention period, and only those", async () => {
    const now = new Date();
    await db.event.createMany({
      data: [
        { sessionId: `rp-${run}-old`, type: "page_view", createdAt: new Date(now.getTime() - (EVENT_RETENTION_DAYS + 1) * 86_400_000) },
        { sessionId: `rp-${run}-new`, type: "page_view", createdAt: new Date(now.getTime() - (EVENT_RETENTION_DAYS - 1) * 86_400_000) },
      ],
    });
    expect(await pruneEvents(now)).toBeGreaterThanOrEqual(1);
    expect(await db.event.count({ where: { sessionId: `rp-${run}-old` } })).toBe(0);
    expect(await db.event.count({ where: { sessionId: `rp-${run}-new` } })).toBe(1);
  });
});

describe("sales over time and by line", () => {
  it("puts each order on its Pakistan day, with every day present", async () => {
    const series = await salesSeries(period, null);
    expect(series.map((d) => d.key)).toEqual(["2024-03-01", "2024-03-02", "2024-03-03", "2024-03-04", "2024-03-05", "2024-03-06", "2024-03-07"]);
    expect(series.map((d) => d.sales)).toEqual([200_000, 0, 400_000, 0, 0, 0, 200_000]);
    expect(series.reduce((s, d) => s + d.orders, 0)).toBe(3);
  });

  it("splits by line and by category", async () => {
    const { byLine, byCategory } = await salesBreakdown(period, null);
    expect(byLine).toEqual([
      { line: "SILVER", sales: 500_000, units: 2, orders: 2 },
      { line: "FASHION", sales: 300_000, units: 3, orders: 2 },
    ]);
    expect(byCategory.find((c) => c.category === `Report FASHION ${run}`)).toMatchObject({ sales: 300_000, units: 3 });
  });
});

describe("products", () => {
  it("ranks pieces, gives sell-through, and margin only when every unit had a cost", async () => {
    const rows = await productPerformance(period, null, true);
    const fa = rows.find((r) => r.productId === pieces.FA.productId)!;
    expect(fa).toMatchObject({ units: 2, sales: 200_000, stock: 8, sellThrough: 20, cost: 80_000, margin: 60 });
    expect(rows.find((r) => r.productId === pieces.FB.productId)).toMatchObject({ cost: null, margin: null });
    expect(rows.find((r) => r.productId === pieces.FD.productId)).toBeUndefined(); // cancelled only
    // Roles that may not see costs get none.
    expect((await productPerformance(period, null, false)).find((r) => r.productId === pieces.FA.productId)).toMatchObject({ cost: null, margin: null });
  });

  it("lists live pieces never sold, counting a cancelled order as not sold", async () => {
    const ids = (await neverSold("FASHION", 1000)).map((p) => p.id);
    expect(ids).toContain(pieces.FN.productId);
    expect(ids).toContain(pieces.FD.productId);
    expect(ids).not.toContain(pieces.FA.productId);
    expect((await neverSold("SILVER", 1000)).map((p) => p.id)).not.toContain(pieces.FN.productId);
  });
});

describe("inventory", () => {
  it("adds stock value at price and cost, silver grams, and a restock list with days left", async () => {
    const before = await inventory(null, true);
    const p = await db.product.create({
      data: {
        line: "SILVER",
        categoryId: made.categories[0],
        slug: `rp-${run}-inv`,
        name: `Report inv ${run}`,
        status: "LIVE",
        variants: {
          create: [
            { sku: `RP-${run}-INV-A`, priceMinor: 100_000, costMinor: 50_000, weightMg: 4_200, stock: 3, isDefault: true },
            { sku: `RP-${run}-INV-B`, priceMinor: 200_000, stock: 0 },
          ],
        },
      },
      include: { variants: { orderBy: { sku: "asc" } } },
    });
    made.products.push(p.id);
    const [a, b] = p.variants;
    // 3 of A sold in the last 30 days: about 30 days of stock left.
    await order(new Date(Date.now() - 2 * 86_400_000).toISOString(), "DELIVERED", [{ piece: { productId: p.id, variantId: a.id, line: "SILVER", name: p.name }, qty: 3, price: 100_000 }]);

    const after = await inventory(null, true);
    expect(after.units - before.units).toBe(3);
    expect(after.atPrice - before.atPrice).toBe(300_000);
    expect(after.atCost! - before.atCost!).toBe(150_000);
    expect(after.uncostedUnits! - before.uncostedUnits!).toBe(0);
    expect(Math.round((after.silverGrams - before.silverGrams) * 10) / 10).toBe(12.6);
    expect(after.restock.find((r) => r.variantId === a.id)).toMatchObject({ stock: 3, sold: 3, daysLeft: 30 });
    expect(after.restock.find((r) => r.variantId === b.id)).toMatchObject({ stock: 0, daysLeft: null });
    // No costs for roles that may not see them.
    expect(await inventory(null, false)).toMatchObject({ atCost: null, uncostedUnits: null });
  });
});

describe("cash on delivery", () => {
  it("measures confirmation, outcomes by city and courier, time to ship and return fees", async () => {
    const cod = await codOperations(period);
    expect(cod).toMatchObject({ decided: 3, confirmed: 2, shipHours: 7.5, returnFees: 20_000 });
    expect(cod.byCity).toEqual([
      { city: "Karachi", delivered: 0, returned: 1 },
      { city: "Lahore", delivered: 1, returned: 0 },
    ]);
    expect(cod.byCourier).toEqual(expect.arrayContaining([{ courier: "postex", delivered: 1, returned: 0 }, { courier: "leopards", delivered: 0, returned: 1 }]));
  });

  it("counts cash pending for every delivered order not yet paid out", async () => {
    const before = (await codOperations(period)).cashPending;
    await order("2024-01-10T07:00:00Z", "DELIVERED", [{ piece: pieces.FB, qty: 1, price: 70_000 }]);
    const after = (await codOperations(period)).cashPending;
    expect(after.orders - before.orders).toBe(1);
    expect(after.amount - before.amount).toBe(95_000); // 700 + 250 delivery
  });
});

describe("daily summary", () => {
  it("collects the Pakistan day's figures against the day before, with no customer details", async () => {
    // 21:00 in Karachi on 7 March: only order E (23:59 that day) falls on 7 March; 6 March had none.
    const s = await collectDailySummary(new Date("2024-03-07T16:00:00Z"));
    expect(s).toMatchObject({ day: "2024-03-07", orders: 1, sales: 200_000, ordersBefore: 0, salesBefore: 0, cancelled: 0 });
    expect(s.top).toEqual([{ name: pieces.S1.name, units: 1, sales: 200_000 }]);
    expect(s.toConfirm).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(s)).not.toMatch(/\+92|Lahore|Karachi/);
  });
});
