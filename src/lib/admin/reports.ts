import "server-only";
import { db } from "@/lib/db";
import { LOW_STOCK } from "@/lib/catalog-types";
import { bucketKeys, type Line, type Period } from "./report-period";

/**
 * Sales, product, inventory and cash-on-delivery reports, straight from orders and stock.
 *
 * Definitions (shown on the dashboard too):
 * - Sales: what the pieces sold for (order lines), without delivery fees. Cancelled orders are left
 *   out; orders that came back are in "sales" but not in "delivered", because that money never arrived.
 * - Delivered: sales from orders delivered or paid out by the courier.
 * - With a line chosen, only that line's pieces count, and an order counts if it has one of them.
 *
 * Every query takes its values as parameters (tagged templates), never as SQL text.
 */

const n = (v: bigint | number | null | undefined) => Number(v ?? 0);
const lineText = (line: Line) => line ?? null;

type Totals = { orders: number; sales: number; units: number; delivered: number; returned: number; cancelled: number; discount: number };

async function totals(from: Date, to: Date, line: Line): Promise<Totals> {
  const [row] = await db.$queryRaw<{ orders: number; sales: bigint; units: bigint; delivered: bigint; returned: number }[]>`
    SELECT count(DISTINCT o.id)::int AS orders,
           COALESCE(sum(i."lineTotalMinor"), 0)::bigint AS sales,
           COALESCE(sum(i.quantity), 0)::bigint AS units,
           COALESCE(sum(i."lineTotalMinor") FILTER (WHERE o.status IN ('DELIVERED', 'CASH_RECEIVED')), 0)::bigint AS delivered,
           count(DISTINCT o.id) FILTER (WHERE o.status = 'RETURNED_TO_ORIGIN')::int AS returned
    FROM "Order" o JOIN "OrderItem" i ON i."orderId" = o.id
    WHERE o."createdAt" >= ${from} AND o."createdAt" < ${to} AND o.status <> 'CANCELLED'
      AND (${lineText(line)}::text IS NULL OR i.line::text = ${lineText(line)}::text)`;
  const [other] = await db.$queryRaw<{ cancelled: number; discount: bigint }[]>`
    SELECT count(*) FILTER (WHERE o.status = 'CANCELLED')::int AS cancelled,
           COALESCE(sum(o."discountMinor") FILTER (WHERE o.status <> 'CANCELLED'), 0)::bigint AS discount
    FROM "Order" o
    WHERE o."createdAt" >= ${from} AND o."createdAt" < ${to}
      AND (${lineText(line)}::text IS NULL OR EXISTS (SELECT 1 FROM "OrderItem" i WHERE i."orderId" = o.id AND i.line::text = ${lineText(line)}::text))`;
  return { orders: row.orders, sales: n(row.sales), units: n(row.units), delivered: n(row.delivered), returned: row.returned, cancelled: other.cancelled, discount: n(other.discount) };
}

/** Distinct browser sessions that viewed a page, from the shop's own visit log. Null until any visit is logged. */
async function visitors(from: Date, to: Date) {
  const [row] = await db.$queryRaw<{ visitors: number; any: boolean }[]>`
    SELECT count(DISTINCT e."sessionId") FILTER (WHERE e."createdAt" >= ${from} AND e."createdAt" < ${to})::int AS visitors,
           EXISTS (SELECT 1 FROM "Event" WHERE type = 'page_view') AS any
    FROM "Event" e WHERE e.type = 'page_view' AND e."createdAt" >= ${from} AND e."createdAt" < ${to}`;
  return row.any ? row.visitors : null;
}

/** The headline numbers for a period and the one before it. */
export async function summary(period: Period, line: Line) {
  const [current, previous, visitsNow, visitsBefore] = await Promise.all([
    totals(period.from, period.to, line),
    totals(period.prevFrom, period.prevTo, line),
    visitors(period.from, period.to),
    visitors(period.prevFrom, period.prevTo),
  ]);
  const aov = (t: Totals) => (t.orders > 0 ? Math.round(t.sales / t.orders) : 0);
  // Conversion: orders per 100 visitors, to one decimal. Unknown until visits are being logged.
  const conversion = (t: Totals, v: number | null) => (v ? Math.round((t.orders / v) * 1000) / 10 : null);
  return {
    current: { ...current, aov: aov(current), visitors: visitsNow, conversion: conversion(current, visitsNow) },
    previous: { ...previous, aov: aov(previous), visitors: visitsBefore, conversion: conversion(previous, visitsBefore) },
  };
}

/** Sales and orders per day (or month), with every bucket present. */
export async function salesSeries(period: Period, line: Line) {
  const format = period.bucket === "day" ? "YYYY-MM-DD" : "YYYY-MM";
  const rows = await db.$queryRaw<{ bucket: string; orders: number; sales: bigint }[]>`
    SELECT to_char((o."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Karachi', ${format}) AS bucket,
           count(DISTINCT o.id)::int AS orders,
           COALESCE(sum(i."lineTotalMinor"), 0)::bigint AS sales
    FROM "Order" o JOIN "OrderItem" i ON i."orderId" = o.id
    WHERE o."createdAt" >= ${period.from} AND o."createdAt" < ${period.to} AND o.status <> 'CANCELLED'
      AND (${lineText(line)}::text IS NULL OR i.line::text = ${lineText(line)}::text)
    GROUP BY 1`;
  const byKey = new Map(rows.map((r) => [r.bucket, r]));
  return bucketKeys(period).map((key) => ({ key, orders: byKey.get(key)?.orders ?? 0, sales: n(byKey.get(key)?.sales) }));
}

/** Sales by line and by category. Pieces deleted since show under "Removed pieces". */
export async function salesBreakdown(period: Period, line: Line) {
  const [byLine, byCategory] = await Promise.all([
    db.$queryRaw<{ line: "SILVER" | "FASHION"; sales: bigint; units: bigint; orders: number }[]>`
      SELECT i.line::text AS line, COALESCE(sum(i."lineTotalMinor"), 0)::bigint AS sales, COALESCE(sum(i.quantity), 0)::bigint AS units, count(DISTINCT o.id)::int AS orders
      FROM "Order" o JOIN "OrderItem" i ON i."orderId" = o.id
      WHERE o."createdAt" >= ${period.from} AND o."createdAt" < ${period.to} AND o.status <> 'CANCELLED'
      GROUP BY i.line ORDER BY 2 DESC`,
    db.$queryRaw<{ category: string | null; line: string; sales: bigint; units: bigint }[]>`
      SELECT c.name AS category, i.line::text AS line, COALESCE(sum(i."lineTotalMinor"), 0)::bigint AS sales, COALESCE(sum(i.quantity), 0)::bigint AS units
      FROM "Order" o JOIN "OrderItem" i ON i."orderId" = o.id
        LEFT JOIN "Product" p ON p.id = i."productId" LEFT JOIN "Category" c ON c.id = p."categoryId"
      WHERE o."createdAt" >= ${period.from} AND o."createdAt" < ${period.to} AND o.status <> 'CANCELLED'
        AND (${lineText(line)}::text IS NULL OR i.line::text = ${lineText(line)}::text)
      GROUP BY c.name, i.line ORDER BY 3 DESC`,
  ]);
  return {
    byLine: byLine.map((r) => ({ line: r.line, sales: n(r.sales), units: n(r.units), orders: r.orders })),
    byCategory: byCategory.map((r) => ({ category: r.category ?? "Removed pieces", line: r.line, sales: n(r.sales), units: n(r.units) })),
  };
}

/** Refunds sent in the period (by when they were sent) and exchange requests opened in it. */
export async function refunds(period: Period) {
  const [sent, opened] = await Promise.all([
    db.exchange.aggregate({ where: { refundedAt: { gte: period.from, lt: period.to } }, _count: { _all: true }, _sum: { refundMinor: true } }),
    db.exchange.count({ where: { createdAt: { gte: period.from, lt: period.to } } }),
  ]);
  return { count: sent._count._all, amount: sent._sum.refundMinor ?? 0, requests: opened };
}

/** How orders were paid (cash on delivery for now; card and wallets arrive in Phase 2). */
export async function paymentMix(period: Period) {
  const rows = await db.$queryRaw<{ method: string; orders: number }[]>`
    SELECT p.method::text AS method, count(DISTINCT o.id)::int AS orders
    FROM "Order" o JOIN "Payment" p ON p."orderId" = o.id
    WHERE o."createdAt" >= ${period.from} AND o."createdAt" < ${period.to} AND o.status <> 'CANCELLED'
    GROUP BY 1 ORDER BY 2 DESC`;
  return rows;
}

/**
 * Pieces by sales in the period, with stock left and sell-through (sold ÷ (sold + in stock)).
 * Cost and margin only where every sold unit had a cost entered, and only for roles that see costs.
 */
export async function productPerformance(period: Period, line: Line, withCost: boolean, limit = 50) {
  const rows = await db.$queryRaw<{ productId: string | null; name: string; line: string; units: bigint; sales: bigint; cost: bigint | null; costed: bigint; stock: bigint | null }[]>`
    SELECT i."productId" AS "productId", max(i.name) AS name, i.line::text AS line,
           sum(i.quantity)::bigint AS units, sum(i."lineTotalMinor")::bigint AS sales,
           sum(i."unitCostMinor" * i.quantity)::bigint AS cost,
           sum(i.quantity) FILTER (WHERE i."unitCostMinor" IS NOT NULL)::bigint AS costed,
           (SELECT sum(v.stock) FROM "Variant" v WHERE v."productId" = i."productId")::bigint AS stock
    FROM "Order" o JOIN "OrderItem" i ON i."orderId" = o.id
    WHERE o."createdAt" >= ${period.from} AND o."createdAt" < ${period.to} AND o.status <> 'CANCELLED'
      AND (${lineText(line)}::text IS NULL OR i.line::text = ${lineText(line)}::text)
    GROUP BY i."productId", i.line, CASE WHEN i."productId" IS NULL THEN i.name END
    ORDER BY sales DESC, units DESC
    LIMIT ${limit}`;
  return rows.map((r) => {
    const units = n(r.units);
    const stock = r.stock === null ? null : n(r.stock);
    const fullyCosted = withCost && r.cost !== null && n(r.costed) === units;
    const sales = n(r.sales);
    return {
      productId: r.productId,
      name: r.name,
      line: r.line,
      units,
      sales,
      stock,
      sellThrough: stock === null ? null : Math.round((units / (units + stock)) * 100),
      cost: fullyCosted ? n(r.cost) : null,
      margin: fullyCosted && sales > 0 ? Math.round(((sales - n(r.cost)) / sales) * 100) : null,
    };
  });
}

/**
 * Pieces by how many visitors opened them in the period (the shop's own visit log), with how many
 * added them to the bag, how many of those visitors went on to order them (linked through the
 * order_placed event) and units sold, to find pieces that draw interest but do not sell. Pieces
 * deleted since drop out.
 */
export async function productInterest(period: Period, line: Line, limit = 20) {
  const rows = await db.$queryRaw<{ productId: string; name: string; line: string; viewers: number; adds: number; buyers: number; sold: bigint }[]>`
    SELECT p.id AS "productId", p.name, p.line::text AS line,
           count(DISTINCT e."sessionId") FILTER (WHERE e.type = 'product_view')::int AS viewers,
           count(DISTINCT e."sessionId") FILTER (WHERE e.type = 'add_to_cart')::int AS adds,
           count(DISTINCT e."sessionId") FILTER (WHERE e.type = 'product_view' AND EXISTS (
             SELECT 1 FROM "Event" op JOIN "OrderItem" i ON i."orderId" = op."orderId" JOIN "Order" o ON o.id = op."orderId"
             WHERE op.type = 'order_placed' AND op."sessionId" = e."sessionId" AND i."productId" = p.id AND o.status <> 'CANCELLED'
               AND op."createdAt" >= ${period.from} AND op."createdAt" < ${period.to}))::int AS buyers,
           COALESCE((SELECT sum(i.quantity) FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId"
             WHERE i."productId" = p.id AND o.status <> 'CANCELLED' AND o."createdAt" >= ${period.from} AND o."createdAt" < ${period.to}), 0)::bigint AS sold
    FROM "Event" e JOIN "Product" p ON p.id = e."productId"
    WHERE e.type IN ('product_view', 'add_to_cart') AND e."createdAt" >= ${period.from} AND e."createdAt" < ${period.to}
      AND (${lineText(line)}::text IS NULL OR p.line::text = ${lineText(line)}::text)
    GROUP BY p.id, p.name, p.line
    HAVING count(*) FILTER (WHERE e.type = 'product_view') > 0
    ORDER BY viewers DESC, p.name ASC
    LIMIT ${limit}`;
  // Share of visitors who opened the piece and then ordered it (0 to 100).
  return rows.map((r) => ({ ...r, sold: n(r.sold), boughtPct: r.viewers > 0 ? Math.round((r.buyers / r.viewers) * 100) : 0 }));
}

/** Live pieces never sold (no order line that was not cancelled), oldest first. */
export async function neverSold(line: Line, limit = 50) {
  return db.$queryRaw<{ id: string; name: string; line: string; createdAt: Date; stock: number }[]>`
    SELECT p.id, p.name, p.line::text AS line, p."createdAt" AS "createdAt", COALESCE((SELECT sum(v.stock) FROM "Variant" v WHERE v."productId" = p.id), 0)::int AS stock
    FROM "Product" p
    WHERE p.status = 'LIVE'
      AND (${lineText(line)}::text IS NULL OR p.line::text = ${lineText(line)}::text)
      AND NOT EXISTS (SELECT 1 FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId" WHERE i."productId" = p.id AND o.status <> 'CANCELLED')
    ORDER BY p."createdAt" ASC
    LIMIT ${limit}`;
}

/**
 * Stock now: units, value at price and at cost (pieces without a cost are counted separately),
 * silver weight in stock, and the restock list: sizes at or below the low-stock mark that sold in
 * the last 30 days, with roughly how many days they will last at that pace.
 */
export async function inventory(line: Line, withCost: boolean, now = new Date()) {
  const since = new Date(now.getTime() - 30 * 86_400_000);
  const [[stock], restock] = await Promise.all([
    db.$queryRaw<{ units: bigint; atPrice: bigint; atCost: bigint; uncosted: bigint; silverMg: bigint }[]>`
      SELECT COALESCE(sum(v.stock), 0)::bigint AS units,
             COALESCE(sum(v.stock::bigint * v."priceMinor"), 0)::bigint AS "atPrice",
             COALESCE(sum(v.stock::bigint * v."costMinor") FILTER (WHERE v."costMinor" IS NOT NULL), 0)::bigint AS "atCost",
             COALESCE(sum(v.stock) FILTER (WHERE v."costMinor" IS NULL), 0)::bigint AS uncosted,
             COALESCE(sum(v.stock::bigint * v."weightMg") FILTER (WHERE p.line = 'SILVER' AND v."weightMg" IS NOT NULL), 0)::bigint AS "silverMg"
      FROM "Variant" v JOIN "Product" p ON p.id = v."productId"
      WHERE p.status <> 'ARCHIVED' AND (${lineText(line)}::text IS NULL OR p.line::text = ${lineText(line)}::text)`,
    db.$queryRaw<{ variantId: string; productId: string; name: string; sku: string; size: string | null; stock: number; sold: bigint }[]>`
      SELECT v.id AS "variantId", p.id AS "productId", p.name, v.sku, v.size, v.stock,
             (SELECT COALESCE(sum(i.quantity), 0) FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId"
               WHERE i."variantId" = v.id AND o.status <> 'CANCELLED' AND o."createdAt" >= ${since})::bigint AS sold
      FROM "Variant" v JOIN "Product" p ON p.id = v."productId"
      WHERE p.status = 'LIVE' AND v.stock <= ${LOW_STOCK}
        AND (${lineText(line)}::text IS NULL OR p.line::text = ${lineText(line)}::text)
      ORDER BY v.stock ASC, p.name ASC
      LIMIT 200`,
  ]);
  return {
    units: n(stock.units),
    atPrice: n(stock.atPrice),
    atCost: withCost ? n(stock.atCost) : null,
    uncostedUnits: withCost ? n(stock.uncosted) : null,
    silverGrams: Math.round(n(stock.silverMg) / 100) / 10,
    restock: restock
      .map((r) => {
        const sold = n(r.sold);
        return { ...r, sold, daysLeft: sold > 0 ? Math.floor(r.stock / (sold / 30)) : null };
      })
      .filter((r) => r.sold > 0 || r.stock === 0)
      .sort((a, b) => (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999) || b.sold - a.sold),
  };
}

/**
 * Cash on delivery for orders placed in the period: how many were confirmed, how they ended (by
 * city and courier), how long to ship. Cash pending is everything delivered but not yet paid out,
 * whenever it was ordered. Courier and city split ignore the line filter (they are about parcels).
 */
export async function codOperations(period: Period) {
  const [[rates], byCity, byCourier, [pending]] = await Promise.all([
    db.$queryRaw<{ decided: number; confirmed: number; shipHours: number | null; returnFees: bigint }[]>`
      SELECT count(*) FILTER (WHERE o.status <> 'NEW')::int AS decided,
             count(*) FILTER (WHERE EXISTS (SELECT 1 FROM "OrderStatusChange" h WHERE h."orderId" = o.id AND h."to" = 'CONFIRMED'))::int AS confirmed,
             (SELECT avg(EXTRACT(EPOCH FROM (s."bookedAt" - o2."createdAt")) / 3600) FROM "Shipment" s JOIN "Order" o2 ON o2.id = s."orderId"
               WHERE o2."createdAt" >= ${period.from} AND o2."createdAt" < ${period.to} AND s."bookedAt" IS NOT NULL)::float AS "shipHours",
             (SELECT COALESCE(sum(s."feeMinor"), 0) FROM "Shipment" s JOIN "Order" o3 ON o3.id = s."orderId"
               WHERE o3."createdAt" >= ${period.from} AND o3."createdAt" < ${period.to} AND s."returnedAt" IS NOT NULL)::bigint AS "returnFees"
      FROM "Order" o
      WHERE o."createdAt" >= ${period.from} AND o."createdAt" < ${period.to}`,
    db.$queryRaw<{ city: string; delivered: number; returned: number }[]>`
      SELECT o."shipCity" AS city,
             count(*) FILTER (WHERE o.status IN ('DELIVERED', 'CASH_RECEIVED'))::int AS delivered,
             count(*) FILTER (WHERE o.status = 'RETURNED_TO_ORIGIN')::int AS returned
      FROM "Order" o
      WHERE o."createdAt" >= ${period.from} AND o."createdAt" < ${period.to} AND o.status IN ('DELIVERED', 'CASH_RECEIVED', 'RETURNED_TO_ORIGIN')
      GROUP BY 1 ORDER BY count(*) DESC, 1 LIMIT 50`,
    db.$queryRaw<{ courier: string; delivered: number; returned: number }[]>`
      SELECT s.courier,
             count(DISTINCT o.id) FILTER (WHERE o.status IN ('DELIVERED', 'CASH_RECEIVED'))::int AS delivered,
             count(DISTINCT o.id) FILTER (WHERE o.status = 'RETURNED_TO_ORIGIN')::int AS returned
      FROM "Order" o JOIN "Shipment" s ON s."orderId" = o.id
      WHERE o."createdAt" >= ${period.from} AND o."createdAt" < ${period.to} AND o.status IN ('DELIVERED', 'CASH_RECEIVED', 'RETURNED_TO_ORIGIN')
      GROUP BY 1 ORDER BY count(DISTINCT o.id) DESC`,
    db.$queryRaw<{ orders: number; amount: bigint }[]>`
      SELECT count(*)::int AS orders, COALESCE(sum(o."totalMinor" - o."advanceMinor"), 0)::bigint AS amount
      FROM "Order" o WHERE o.status = 'DELIVERED'`,
  ]);
  return {
    decided: rates.decided,
    confirmed: rates.confirmed,
    shipHours: rates.shipHours === null ? null : Math.round(rates.shipHours * 10) / 10,
    returnFees: n(rates.returnFees),
    byCity,
    byCourier,
    cashPending: { orders: pending.orders, amount: n(pending.amount) },
  };
}
