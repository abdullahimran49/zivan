import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { LOW_STOCK } from "@/lib/catalog-types";
import { cohortTable, orderBands, type FunnelCount, type SourceOrders, type SourceVisits } from "./insights";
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
               AND op."createdAt" >= e."createdAt" AND op."createdAt" >= ${period.from} AND op."createdAt" < ${period.to}))::int AS buyers,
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
               WHERE i."variantId" = v.id AND o.status NOT IN ('CANCELLED', 'RETURNED_TO_ORIGIN') AND o."createdAt" >= ${since})::bigint AS sold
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

// ─── Deeper reports (v1.1): funnel, marketing by source, lifetime value, cohorts ─────────
// Shaped by the pure rules in `insights.ts`.

/**
 * Visitors (browser sessions in the visit log) who did each funnel step in the period, by device.
 * "Order placed" is logged by the server, which does not know the device, so each visitor's device
 * is taken from their own visits.
 */
export async function funnelCounts(period: Period): Promise<FunnelCount[]> {
  return db.$queryRaw<FunnelCount[]>`
    WITH dev AS (
      SELECT "sessionId", max(device) AS device FROM "Event"
      WHERE device IS NOT NULL AND "createdAt" >= ${period.from} AND "createdAt" < ${period.to}
      GROUP BY "sessionId"
    )
    SELECT e.type, COALESCE(e.device, dev.device) AS device, count(DISTINCT e."sessionId")::int AS visitors
    FROM "Event" e LEFT JOIN dev ON dev."sessionId" = e."sessionId"
    WHERE e."createdAt" >= ${period.from} AND e."createdAt" < ${period.to}
      AND e.type IN ('page_view', 'product_view', 'add_to_cart', 'checkout_started', 'order_placed')
    GROUP BY e.type, COALESCE(e.device, dev.device)`;
}

/**
 * Visitors and orders per source in the period. A visitor counts for the source their visit came
 * from (the visit log notes it when they arrive). An order counts for its own saved source if it has
 * one, otherwise the source of the shopper's latest visit before ordering, found through the "order
 * placed" entry the server logs with their visitor id ("not known" for shoppers who are not tracked).
 * Sales are what the pieces sold for (as on the overview); cancelled orders are left out.
 */
export async function marketingSources(period: Period): Promise<{ visits: SourceVisits[]; orders: SourceOrders[] }> {
  const [visits, orders] = await Promise.all([
    db.$queryRaw<SourceVisits[]>`
      SELECT source, count(DISTINCT "sessionId")::int AS visitors
      FROM "Event"
      WHERE type = 'page_view' AND source IS NOT NULL AND "createdAt" >= ${period.from} AND "createdAt" < ${period.to}
      GROUP BY source`,
    db.$queryRaw<{ source: string | null; orders: number; sales: bigint; delivered: number; deliveredSales: bigint; returned: number }[]>`
      SELECT COALESCE(o.source, (
               SELECT v.source FROM "Event" placed JOIN "Event" v ON v."sessionId" = placed."sessionId"
               WHERE placed.type = 'order_placed' AND placed."orderId" = o.id AND v.source IS NOT NULL AND v."createdAt" <= o."createdAt"
               ORDER BY v."createdAt" DESC LIMIT 1
             )) AS source,
             count(*)::int AS orders,
             COALESCE(sum(o."subtotalMinor"), 0)::bigint AS sales,
             count(*) FILTER (WHERE o.status IN ('DELIVERED', 'CASH_RECEIVED'))::int AS delivered,
             COALESCE(sum(o."subtotalMinor") FILTER (WHERE o.status IN ('DELIVERED', 'CASH_RECEIVED')), 0)::bigint AS "deliveredSales",
             count(*) FILTER (WHERE o.status = 'RETURNED_TO_ORIGIN')::int AS returned
      FROM "Order" o
      WHERE o.status <> 'CANCELLED' AND o."createdAt" >= ${period.from} AND o."createdAt" < ${period.to}
      GROUP BY 1`,
  ]);
  return { visits, orders: orders.map((o) => ({ ...o, sales: n(o.sales), deliveredSales: n(o.deliveredSales) })) };
}

/**
 * Customers whose first order (not cancelled) falls in [since, until): how many, what they spend
 * (delivered orders less refunds, as on the customers page), how often they come back, and how long
 * the second order takes. All time when no dates are given.
 */
export async function customerValue({ since = new Date(0), until = new Date("9999-01-01") }: { since?: Date; until?: Date } = {}) {
  const base = Prisma.sql`
    WITH per AS (
      SELECT o."customerId" AS id,
             count(*) FILTER (WHERE o.status <> 'CANCELLED')::int AS orders,
             COALESCE(sum(o."totalMinor") FILTER (WHERE o.status IN ('DELIVERED', 'CASH_RECEIVED')), 0)::bigint AS delivered,
             min(o."createdAt") FILTER (WHERE o.status <> 'CANCELLED') AS first_at
      FROM "Order" o GROUP BY o."customerId"
    ), refunds AS (
      SELECT r."customerId" AS id, sum(e."refundMinor")::bigint AS refunded
      FROM "Exchange" e JOIN "Order" r ON r.id = e."orderId" WHERE e."refundedAt" IS NOT NULL GROUP BY r."customerId"
    ), second AS (
      SELECT id, at FROM (
        SELECT "customerId" AS id, "createdAt" AS at, row_number() OVER (PARTITION BY "customerId" ORDER BY "createdAt") AS rn
        FROM "Order" WHERE status <> 'CANCELLED'
      ) x WHERE rn = 2
    ), cust AS (
      SELECT p.id, p.orders, p.first_at, s.at AS second_at, GREATEST(p.delivered - COALESCE(r.refunded, 0), 0) AS spent
      FROM per p LEFT JOIN refunds r ON r.id = p.id LEFT JOIN second s ON s.id = p.id
      WHERE p.orders > 0 AND p.first_at >= ${since} AND p.first_at < ${until}
    )`;
  const [[sum], bands, top] = await Promise.all([
    db.$queryRaw<{ customers: number; spent: bigint; median: number | null; orders: number; repeat: number; days: number | null }[]>`
      ${base}
      SELECT count(*)::int AS customers,
             COALESCE(sum(spent), 0)::bigint AS spent,
             percentile_cont(0.5) WITHIN GROUP (ORDER BY spent)::float AS median,
             COALESCE(sum(orders), 0)::int AS orders,
             count(*) FILTER (WHERE orders >= 2)::int AS repeat,
             (avg(EXTRACT(EPOCH FROM second_at - first_at)) / 86400)::float AS days
      FROM cust`,
    db.$queryRaw<{ orders: number; customers: number }[]>`${base} SELECT orders, count(*)::int AS customers FROM cust GROUP BY orders`,
    db.$queryRaw<{ id: string; name: string | null; erased: boolean; orders: number; spent: bigint; first_at: Date }[]>`
      ${base}
      SELECT c.id, k.name, k."erasedAt" IS NOT NULL AS erased, c.orders, c.spent, c.first_at
      FROM cust c JOIN "Customer" k ON k.id = c.id
      WHERE c.spent > 0 ORDER BY c.spent DESC, c.orders DESC, c.id LIMIT 10`,
  ]);
  const customers = sum.customers;
  return {
    customers,
    spent: n(sum.spent),
    average: customers ? Math.round(n(sum.spent) / customers) : 0,
    median: Math.round(sum.median ?? 0),
    ordersPerCustomer: customers ? Math.round((sum.orders / customers) * 10) / 10 : 0,
    repeat: sum.repeat,
    repeatRate: customers ? Math.round((sum.repeat / customers) * 100) : 0,
    daysToSecond: sum.days === null ? null : Math.round(sum.days),
    bands: orderBands(bands),
    top: top.map((t) => ({ ...t, spent: n(t.spent) })),
  };
}

/**
 * Cohorts by the month (Pakistan time) of each customer's first order, from `first` to `last`
 * ("YYYY-MM"): per month after, how many of them ordered, and their delivered sales.
 */
export async function cohorts(first: string, last: string, span: number) {
  const idx = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7));
  const label = (i: number) => {
    const y = Math.floor((i - 1) / 12);
    return `${y}-${String(i - y * 12).padStart(2, "0")}`;
  };
  const base = Prisma.sql`
    WITH o AS (
      SELECT "customerId" AS c, status, "totalMinor" AS t,
             (EXTRACT(YEAR FROM "createdAt" + interval '5 hours') * 12 + EXTRACT(MONTH FROM "createdAt" + interval '5 hours'))::int AS m
      FROM "Order" WHERE status <> 'CANCELLED'
    ), firsts AS (
      SELECT c, min(m) AS cohort, count(*) AS orders FROM o GROUP BY c
    )`;
  const [cells, again] = await Promise.all([
    db.$queryRaw<{ cohort: number; after: number; customers: number; spent: bigint }[]>`
      ${base}
      SELECT f.cohort, o.m - f.cohort AS after, count(DISTINCT o.c)::int AS customers,
             COALESCE(sum(o.t) FILTER (WHERE o.status IN ('DELIVERED', 'CASH_RECEIVED')), 0)::bigint AS spent
      FROM o JOIN firsts f ON f.c = o.c
      WHERE f.cohort BETWEEN ${idx(first)} AND ${idx(last)}
      GROUP BY f.cohort, o.m - f.cohort`,
    db.$queryRaw<{ cohort: number; customers: number }[]>`
      ${base}
      SELECT cohort, count(*)::int AS customers FROM firsts
      WHERE orders >= 2 AND cohort BETWEEN ${idx(first)} AND ${idx(last)} GROUP BY cohort`,
  ]);
  return cohortTable(
    cells.map((c) => ({ cohort: label(c.cohort), monthsAfter: c.after, customers: c.customers, spent: n(c.spent) })),
    again.map((a) => ({ cohort: label(a.cohort), customers: a.customers })),
    first,
    last,
    span,
  );
}
