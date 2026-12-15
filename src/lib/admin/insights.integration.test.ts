import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "../db";
import { biggestDrop, funnelFor, sourceRows } from "./insights";
import { parsePeriod } from "./report-period";
import { cohorts, customerValue, funnelCounts, marketingSources } from "./reports";

/**
 * Deeper reports against a real Postgres. The fixture is May to July 2024, which no other test or
 * seed touches: three visitors, three customers, and orders that were delivered, came back,
 * cancelled or are still open. Cleans up after itself.
 */

const run = randomBytes(4).toString("hex");
const customers: string[] = [];
const { period: may } = parsePeriod({ period: "custom", from: "2024-05-01", to: "2024-05-31" }, new Date("2024-08-01T12:00:00Z"));

async function customer(i: number) {
  const c = await db.customer.create({ data: { phone: `+9230${run.slice(0, 4).replace(/\D/g, "1")}${i}${String(Date.now()).slice(-3)}`.slice(0, 13), name: `Insight ${run} ${i}` } });
  customers.push(c.id);
  return c.id;
}

const order = (customerId: string, at: string, status: "NEW" | "DELIVERED" | "RETURNED_TO_ORIGIN" | "CANCELLED", subtotal: number, source: string | null) =>
  db.order.create({
    data: { customerId, status, createdAt: new Date(at), source, shipName: "Insight", shipPhone: "+923000000000", shipLine1: "x", shipCity: "Lahore", subtotalMinor: subtotal, shippingMinor: 25_000, totalMinor: subtotal + 25_000 },
  });

const event = (session: string, type: string, extra: { source?: string; device?: string } = {}) =>
  db.event.create({ data: { sessionId: `${run}-${session}`, type, createdAt: new Date("2024-05-15T09:00:00Z"), source: extra.source ?? null, device: extra.device ?? null } });

beforeAll(async () => {
  const [a, b, c] = [await customer(1), await customer(2), await customer(3)];
  await order(a, "2024-05-10T10:00:00Z", "DELIVERED", 100_000, "instagram");
  await order(a, "2024-06-12T10:00:00Z", "DELIVERED", 200_000, "instagram");
  await order(b, "2024-05-01T08:00:00Z", "CANCELLED", 900_000, "whatsapp");
  await order(b, "2024-05-20T10:00:00Z", "RETURNED_TO_ORIGIN", 150_000, "whatsapp");
  await order(c, "2024-06-03T10:00:00Z", "NEW", 80_000, null);
  // An order with no saved source, placed by tracked visitor s3 (who came from Instagram).
  const viaLog = await order(c, "2024-05-16T10:00:00Z", "NEW", 60_000, null);
  await db.event.create({ data: { sessionId: `${run}-s3`, type: "order_placed", orderId: viaLog.id, createdAt: new Date("2024-05-16T10:00:00Z") } });
  for (const t of ["page_view", "product_view", "add_to_cart", "checkout_started", "order_placed"]) await event("s1", t, { source: t === "page_view" ? "instagram" : undefined, device: "mobile" });
  await event("s2", "page_view", { source: "whatsapp", device: "desktop" });
  await event("s2", "product_view", { device: "desktop" });
  await event("s3", "page_view", { source: "instagram", device: "mobile" });
});

afterAll(async () => {
  await db.event.deleteMany({ where: { sessionId: { startsWith: `${run}-` } } });
  await db.order.deleteMany({ where: { customerId: { in: customers } } });
  await db.customer.deleteMany({ where: { id: { in: customers } } });
});

describe("deeper reports", () => {
  it("counts the funnel by visitor and device", async () => {
    const counts = await funnelCounts(may);
    expect(funnelFor(counts, "all").map((s) => s.visitors)).toEqual([3, 2, 1, 1, 2]);
    // s3's order was logged by the server without a device; it counts as the phone s3 browsed on.
    expect(funnelFor(counts, "mobile").map((s) => s.visitors)).toEqual([2, 1, 1, 1, 2]);
    expect(biggestDrop(funnelFor(counts, "all"))).toEqual({ from: "Viewed a piece", to: "Added to bag", kept: 50 });
  });

  it("reads visits and orders per source, leaving cancelled orders out", async () => {
    const { visits, orders } = await marketingSources(may);
    const rows = sourceRows(visits, orders);
    // Instagram: one order saved with its source, one found through the visit log.
    expect(rows.map((r) => [r.source, r.visitors, r.orders, r.sales, r.successRate])).toEqual([
      ["instagram", 2, 2, 160_000, 100],
      ["whatsapp", 1, 1, 150_000, 0],
    ]);
  });

  it("works out lifetime value for customers who first ordered in a window", async () => {
    const v = await customerValue({ since: new Date("2024-04-30T19:00:00Z"), until: new Date("2024-05-31T19:00:00Z") });
    // A (delivered twice, 33 days apart), B (came back, plus a cancelled order) and C (two open orders, 18 days apart).
    expect(v).toMatchObject({ customers: 3, spent: 350_000, average: 116_667, ordersPerCustomer: 1.7, repeat: 2, repeatRate: 67, daysToSecond: 26 });
    expect(v.bands.map((b) => b.customers)).toEqual([1, 2, 0, 0]);
    expect(v.top.map((t) => [t.name, t.spent, t.orders])).toEqual([[`Insight ${run} 1`, 350_000, 2]]);
  });

  it("builds cohorts by first-order month", async () => {
    // All three first ordered in May; A and C ordered again in June.
    expect(await cohorts("2024-05", "2024-07", 2)).toEqual([{ cohort: "2024-05", customers: 3, returned: [67, 0], ever: 67, valuePerCustomer: 116_667 }]);
  });
});
