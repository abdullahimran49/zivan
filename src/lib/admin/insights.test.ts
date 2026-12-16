import { describe, expect, it } from "vitest";
import { addMonths, biggestDrop, cohortTable, funnelFor, monthLabel, monthsBetween, orderBands, sourceRows } from "./insights";

describe("funnel", () => {
  const counts = [
    { type: "page_view", device: "mobile", visitors: 800 },
    { type: "page_view", device: "desktop", visitors: 200 },
    { type: "product_view", device: "mobile", visitors: 400 },
    { type: "product_view", device: "desktop", visitors: 120 },
    { type: "add_to_cart", device: "mobile", visitors: 40 },
    { type: "add_to_cart", device: "desktop", visitors: 20 },
    { type: "checkout_started", device: "mobile", visitors: 30 },
    { type: "checkout_started", device: null, visitors: 2 },
    { type: "order_placed", device: "mobile", visitors: 12 },
  ];
  it("counts each step, its share of the step before and of all visitors", () => {
    const all = funnelFor(counts, "all");
    expect(all.map((s) => [s.visitors, s.ofPrevious, s.ofFirst])).toEqual([
      [1000, null, null],
      [520, 52, 52],
      [60, 11.5, 6],
      [32, 53.3, 3.2],
      [12, 37.5, 1.2],
    ]);
    expect(funnelFor(counts, "desktop").map((s) => s.visitors)).toEqual([200, 120, 20, 0, 0]);
  });
  it("names the step that loses most", () => {
    expect(biggestDrop(funnelFor(counts, "all"))).toEqual({ from: "Viewed a piece", to: "Added to bag", kept: 11.5 });
    expect(biggestDrop(funnelFor([], "all"))).toBeNull();
  });
});

describe("sourceRows", () => {
  it("joins visits and orders, works out conversion and delivery success, puts unknown last", () => {
    const rows = sourceRows(
      [
        { source: "instagram", visitors: 500 },
        { source: "google", visitors: 100 },
        { source: null, visitors: 30 },
      ],
      [
        { source: "instagram", orders: 10, sales: 50_000_00, delivered: 6, deliveredSales: 30_000_00, returned: 2 },
        { source: "whatsapp", orders: 4, sales: 60_000_00, delivered: 4, deliveredSales: 60_000_00, returned: 0 },
        { source: "nonsense", orders: 1, sales: 1_000_00, delivered: 0, deliveredSales: 0, returned: 1 },
      ],
    );
    expect(rows.map((r) => [r.source, r.visitors, r.orders, r.conversion, r.aov, r.successRate])).toEqual([
      ["whatsapp", 0, 4, null, 15_000_00, 100],
      ["instagram", 500, 10, 2, 5_000_00, 75],
      ["google", 100, 0, 0, 0, null],
      ["unknown", 30, 1, 3.3, 1_000_00, 0],
    ]);
  });
});

describe("customers", () => {
  it("groups customers by how many orders they placed", () => {
    expect(orderBands([{ orders: 1, customers: 70 }, { orders: 2, customers: 20 }, { orders: 3, customers: 6 }, { orders: 4, customers: 2 }, { orders: 9, customers: 1 }])).toEqual([
      { label: "1 order", customers: 70 },
      { label: "2 orders", customers: 20 },
      { label: "3 to 4", customers: 8 },
      { label: "5 or more", customers: 1 },
    ]);
  });
});

describe("cohorts", () => {
  it("counts months across years", () => {
    expect(addMonths("2026-11", 3)).toBe("2027-02");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(monthsBetween("2025-12", "2026-02")).toBe(2);
    expect(monthLabel("2026-03")).toBe("Mar 2026");
  });
  it("builds the table newest first, blank for months still to come, skipping empty months", () => {
    const rows = cohortTable(
      [
        { cohort: "2026-10", monthsAfter: 0, customers: 50, spent: 100_000_00 },
        { cohort: "2026-10", monthsAfter: 1, customers: 10, spent: 20_000_00 },
        { cohort: "2026-10", monthsAfter: 2, customers: 5, spent: 5_000_00 },
        { cohort: "2026-12", monthsAfter: 0, customers: 20, spent: 30_000_00 },
      ],
      [{ cohort: "2026-10", customers: 12 }],
      "2026-10",
      "2026-12",
      3,
    );
    expect(rows).toEqual([
      { cohort: "2026-12", customers: 20, returned: [null, null, null], ever: 0, valuePerCustomer: 1_500_00 },
      { cohort: "2026-10", customers: 50, returned: [20, 10, null], ever: 24, valuePerCustomer: 2_500_00 },
    ]);
  });
});
