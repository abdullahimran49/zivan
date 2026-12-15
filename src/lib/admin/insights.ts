/**
 * Deeper reports (plan v2, v1.1): the funnel, marketing by source, customer lifetime value and
 * cohorts. The queries are in `reports.ts`; the shaping is here, pure, so it is tested without a
 * database. Every figure is a count of the shop's own records: no personal data leaves the dashboard.
 */
import { sources, type Source } from "@/lib/analytics/events";

// ─── Funnel ──────────────────────────────────────────────────────────────────

export const FUNNEL_STEPS = [
  { type: "page_view", label: "Visited the shop" },
  { type: "product_view", label: "Viewed a piece" },
  { type: "add_to_cart", label: "Added to bag" },
  { type: "checkout_started", label: "Started checkout" },
  { type: "order_placed", label: "Placed an order" },
] as const;
export type FunnelType = (typeof FUNNEL_STEPS)[number]["type"];
export type Device = "mobile" | "desktop" | "all";

/** Visitors (browser sessions) who did each kind of thing in the period, by device. */
export type FunnelCount = { type: string; device: string | null; visitors: number };

export type FunnelStep = { type: FunnelType; label: string; visitors: number; ofPrevious: number | null; ofFirst: number | null };

const pct1 = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : null);

/**
 * The funnel for one device (or all): each step's visitors, the share of the step before that went
 * on, and the share of all visitors. A visitor counts at a step if they did it at all in the period
 * (a "Buy now" shopper reaches checkout without the bag), so a step can exceed the one before it.
 */
export function funnelFor(counts: FunnelCount[], device: Device): FunnelStep[] {
  const of = (type: string) => counts.filter((c) => c.type === type && (device === "all" || c.device === device)).reduce((n, c) => n + c.visitors, 0);
  const first = of("page_view");
  return FUNNEL_STEPS.map((s, i) => {
    const visitors = of(s.type);
    return { type: s.type, label: s.label, visitors, ofPrevious: i === 0 ? null : pct1(visitors, of(FUNNEL_STEPS[i - 1].type)), ofFirst: i === 0 ? null : pct1(visitors, first) };
  });
}

/** The step that loses the most visitors (lowest share carried on), to point staff at it. */
export function biggestDrop(steps: FunnelStep[]) {
  const candidates = steps.slice(1).filter((s) => s.ofPrevious !== null);
  if (!candidates.length) return null;
  const worst = candidates.reduce((a, b) => ((b.ofPrevious ?? 101) < (a.ofPrevious ?? 101) ? b : a));
  const i = steps.indexOf(worst);
  return { from: steps[i - 1].label, to: worst.label, kept: worst.ofPrevious! };
}

// ─── Marketing by source ─────────────────────────────────────────────────────

export const SOURCE_LABELS: Record<Source | "unknown", string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  google: "Google",
  whatsapp: "WhatsApp",
  tiktok: "TikTok",
  youtube: "YouTube",
  direct: "Direct (typed or bookmarked)",
  other: "Other websites",
  unknown: "Not known",
};

export type SourceVisits = { source: string | null; visitors: number };
export type SourceOrders = { source: string | null; orders: number; sales: number; delivered: number; deliveredSales: number; returned: number };
export type SourceRow = SourceOrders & { source: Source | "unknown"; label: string; visitors: number; conversion: number | null; aov: number; successRate: number | null };

const sourceKey = (s: string | null): Source | "unknown" => ((sources as readonly string[]).includes(s ?? "") ? (s as Source) : "unknown");

/**
 * One row per source with visits or orders: conversion (orders per 100 visitors from it), average
 * order, and delivery success (delivered out of delivered + came back), the number that matters for
 * cash on delivery: a source whose orders are refused costs two delivery fees each.
 */
export function sourceRows(visits: SourceVisits[], orders: SourceOrders[]): SourceRow[] {
  const keys = new Set([...visits.map((v) => sourceKey(v.source)), ...orders.map((o) => sourceKey(o.source))]);
  const rows = [...keys].map((source) => {
    const v = visits.filter((x) => sourceKey(x.source) === source).reduce((n, x) => n + x.visitors, 0);
    const o = orders.filter((x) => sourceKey(x.source) === source);
    const sum = (k: keyof Omit<SourceOrders, "source">) => o.reduce((n, x) => n + x[k], 0);
    const totals = { orders: sum("orders"), sales: sum("sales"), delivered: sum("delivered"), deliveredSales: sum("deliveredSales"), returned: sum("returned") };
    return {
      source,
      label: SOURCE_LABELS[source],
      visitors: v,
      ...totals,
      conversion: v > 0 ? pct1(totals.orders, v) : null,
      aov: totals.orders > 0 ? Math.round(totals.sales / totals.orders) : 0,
      successRate: totals.delivered + totals.returned > 0 ? Math.round((totals.delivered / (totals.delivered + totals.returned)) * 100) : null,
    };
  });
  // Biggest sellers first; "not known" last.
  return rows.sort((a, b) => Number(a.source === "unknown") - Number(b.source === "unknown") || b.sales - a.sales || b.visitors - a.visitors);
}

// ─── Customers ───────────────────────────────────────────────────────────────

/** How many orders customers have placed (not cancelled), grouped for a small chart. */
export const ORDER_BANDS = [
  { label: "1 order", min: 1, max: 1 },
  { label: "2 orders", min: 2, max: 2 },
  { label: "3 to 4", min: 3, max: 4 },
  { label: "5 or more", min: 5, max: Infinity },
] as const;

export function orderBands(counts: { orders: number; customers: number }[]) {
  return ORDER_BANDS.map((b) => ({ label: b.label, customers: counts.filter((c) => c.orders >= b.min && c.orders <= b.max).reduce((n, c) => n + c.customers, 0) }));
}

// ─── Cohorts ─────────────────────────────────────────────────────────────────

/** Customers by the month (Pakistan time) of their first order, and who ordered again N months on. */
export type CohortCell = { cohort: string; monthsAfter: number; customers: number; spent: number };
export type CohortRow = {
  cohort: string;
  /** Customers whose first order was this month. */
  customers: number;
  /** Share of them who ordered in month 1, 2, … after; null for months still to come. */
  returned: (number | null)[];
  /** Share who ordered again at any time since. */
  ever: number;
  /** Delivered sales per customer so far (paisa). */
  valuePerCustomer: number;
};

/** Months shown in the cohort table, and months after the first order that are followed. */
export const COHORT_MONTHS = 12;
export const COHORT_SPAN = 6;

/** "2026-03" plus n months. */
export function addMonths(month: string, n: number) {
  const [y, m] = month.split("-").map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}

export const monthsBetween = (a: string, b: string) => {
  const [ya, ma] = a.split("-").map(Number);
  const [yb, mb] = b.split("-").map(Number);
  return yb * 12 + mb - (ya * 12 + ma);
};

/**
 * The cohort table: one row per first-order month from `first` to `last`, with the share of its
 * customers who ordered in each later month (up to `span`), blank where that month has not come yet.
 * `cells` holds, per cohort and months after: customers who ordered then, and their delivered sales.
 * `everAgain` is, per cohort, customers who ordered again at any time.
 */
export function cohortTable(cells: CohortCell[], everAgain: { cohort: string; customers: number }[], first: string, last: string, span: number): CohortRow[] {
  const rows: CohortRow[] = [];
  for (let month = first; monthsBetween(month, last) >= 0; month = addMonths(month, 1)) {
    const own = cells.filter((c) => c.cohort === month);
    const size = own.find((c) => c.monthsAfter === 0)?.customers ?? 0;
    if (size === 0) continue;
    const open = monthsBetween(month, last);
    const share = (n: number) => Math.round((n / size) * 100);
    rows.push({
      cohort: month,
      customers: size,
      returned: Array.from({ length: span }, (_, i) => (i + 1 > open ? null : share(own.find((c) => c.monthsAfter === i + 1)?.customers ?? 0))),
      ever: share(everAgain.find((e) => e.cohort === month)?.customers ?? 0),
      valuePerCustomer: Math.round(own.reduce((n, c) => n + c.spent, 0) / size),
    });
  }
  return rows.reverse();
}

/** "2026-03" as "Mar 2026". */
export const monthLabel = (month: string) => new Date(`${month}-15T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
