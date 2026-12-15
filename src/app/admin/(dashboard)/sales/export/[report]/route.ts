import { viewedNotBought } from "@/lib/admin/interest";
import { courierLabel } from "@/lib/admin/order-flow";
import { type Cell, csvRupees, toCsv } from "@/lib/admin/csv";
import { parseLine, parsePeriod, pkDay, share } from "@/lib/admin/report-period";
import { addMonths, COHORT_MONTHS, COHORT_SPAN, funnelFor, sourceRows } from "@/lib/admin/insights";
import { cohorts, codOperations, funnelCounts, inventory, marketingSources, neverSold, productInterest, productPerformance, salesBreakdown, salesSeries } from "@/lib/admin/reports";
import { can } from "@/lib/staff/roles";
import { getStaff } from "@/lib/staff/session";

/**
 * The sales page's tables as CSV files. Same gate as the page (signed in, 2FA set up, a role that
 * may see sales), answered with a status code rather than a redirect, since a download has no page
 * to land on. Cost and margin columns only for roles that see costs. Never cached.
 */

const lineName = (l: string) => (l === "SILVER" ? "Silver" : "Fashion");
const pkDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" });

type Sheet = { header: string[]; rows: Cell[][] };
type Ctx = { period: ReturnType<typeof parsePeriod>["period"]; line: ReturnType<typeof parseLine>; withCost: boolean };

const reports: Record<string, (c: Ctx) => Promise<Sheet>> = {
  async funnel({ period }) {
    const counts = await funnelCounts(period);
    const [all, mobile, desktop] = (["all", "mobile", "desktop"] as const).map((d) => funnelFor(counts, d));
    return {
      header: ["Step", "Visitors", "Of the step before (%)", "Of all visitors (%)", "Phones", "Computers"],
      rows: all.map((s, i) => [s.label, s.visitors, s.ofPrevious, s.ofFirst, mobile[i].visitors, desktop[i].visitors]),
    };
  },
  async sources({ period }) {
    const { visits, orders } = await marketingSources(period);
    return {
      header: ["Source", "Visitors", "Orders", "Conversion (%)", "Sales (Rs)", "Average order (Rs)", "Delivered", "Came back", "Delivered (%)", "Delivered sales (Rs)"],
      rows: sourceRows(visits, orders).map((s) => [s.label, s.visitors, s.orders, s.conversion, csvRupees(s.sales), s.orders ? csvRupees(s.aov) : null, s.delivered, s.returned, s.successRate, csvRupees(s.deliveredSales)]),
    };
  },
  async cohorts() {
    const thisMonth = pkDay(new Date()).slice(0, 7);
    const rows = await cohorts(addMonths(thisMonth, -(COHORT_MONTHS - 1)), thisMonth, COHORT_SPAN);
    return {
      header: ["First order month", "Customers", ...Array.from({ length: COHORT_SPAN }, (_, i) => `Ordered in month ${i + 1} (%)`), "Ordered again (%)", "Delivered sales per customer (Rs)"],
      rows: rows.map((r) => [r.cohort, r.customers, ...r.returned, r.ever, csvRupees(r.valuePerCustomer)]),
    };
  },
  async sales({ period, line }) {
    const points = await salesSeries(period, line);
    return { header: [period.bucket === "day" ? "Day" : "Month", "Orders", "Sales (Rs)"], rows: points.map((p) => [p.key, p.orders, csvRupees(p.sales)]) };
  },
  async lines({ period, line }) {
    const { byLine } = await salesBreakdown(period, line);
    const total = byLine.reduce((s, l) => s + l.sales, 0);
    return { header: ["Line", "Orders", "Pieces", "Sales (Rs)", "Share (%)"], rows: byLine.map((l) => [lineName(l.line), l.orders, l.units, csvRupees(l.sales), share(l.sales, total)]) };
  },
  async categories({ period, line }) {
    const { byCategory } = await salesBreakdown(period, line);
    return { header: ["Category", "Line", "Pieces", "Sales (Rs)"], rows: byCategory.map((c) => [c.category, lineName(c.line), c.units, csvRupees(c.sales)]) };
  },
  async products({ period, line, withCost }) {
    const rows = await productPerformance(period, line, withCost, 1000);
    return {
      header: ["Piece", "Line", "Sold", "Sales (Rs)", "In stock", "Sell-through (%)", ...(withCost ? ["Cost (Rs)", "Margin (%)"] : [])],
      rows: rows.map((p) => [
        p.productId ? p.name : `${p.name} (removed)`,
        lineName(p.line),
        p.units,
        csvRupees(p.sales),
        p.stock,
        p.sellThrough,
        ...(withCost ? [csvRupees(p.cost), p.margin] : []),
      ]),
    };
  },
  async viewed({ period, line }) {
    const rows = await productInterest(period, line, 1000);
    return {
      header: ["Piece", "Line", "Visitors", "Added to bag", "Viewers who bought (%)", "Pieces sold"],
      rows: rows.map((p) => [p.name, lineName(p.line), p.viewers, p.adds, p.boughtPct, p.sold]),
    };
  },
  async "viewed-unsold"({ period, line }) {
    const { rows } = viewedNotBought(await productInterest(period, line, 1000));
    return {
      header: ["Piece", "Line", "Visitors", "Added to bag", "Ordered", "At the average", "Missed"],
      rows: rows.map((p) => [p.name, lineName(p.line), p.viewers, p.adds, p.buyers, p.expected, p.missed]),
    };
  },
  async restock({ line, withCost }) {
    const stock = await inventory(line, withCost);
    return {
      header: ["Piece", "SKU", "Size", "Left", "Sold, last 30 days", "Lasts about (days)"],
      rows: stock.restock.map((r) => [r.name, r.sku, r.size, r.stock, r.sold, r.stock === 0 ? 0 : r.daysLeft]),
    };
  },
  async "never-sold"({ line }) {
    const rows = await neverSold(line, 1000);
    return { header: ["Piece", "Line", "In stock", "Live since"], rows: rows.map((p) => [p.name, lineName(p.line), p.stock, pkDate.format(p.createdAt)]) };
  },
  async "cod-cities"({ period }) {
    const cod = await codOperations(period);
    const rate = (d: number, r: number) => share(r, d + r);
    return {
      header: ["Group", "Name", "Delivered", "Came back", "Return rate (%)"],
      rows: [
        ...cod.byCity.map((c) => ["City", c.city, c.delivered, c.returned, rate(c.delivered, c.returned)]),
        ...cod.byCourier.map((c) => ["Courier", courierLabel(c.courier), c.delivered, c.returned, rate(c.delivered, c.returned)]),
      ],
    };
  },
};

const plain = (body: string, status: number) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } });

export async function GET(request: Request, { params }: RouteContext<"/admin/sales/export/[report]">) {
  const staff = await getStaff();
  if (!staff || !staff.twoFactorEnabled) return plain("Sign in to download reports.", 401);
  if (!can(staff.role, "sales.view")) return plain("Your role cannot see sales.", 403);

  const { report } = await params;
  const build = Object.hasOwn(reports, report) ? reports[report] : undefined;
  if (!build) return plain("No such report.", 404);

  const sp = new URL(request.url).searchParams;
  const { period, error } = parsePeriod({ period: sp.get("period") ?? undefined, from: sp.get("from") ?? undefined, to: sp.get("to") ?? undefined });
  if (error) return plain(error, 400);
  const line = parseLine(sp.get("line"));

  const sheet = await build({ period, line, withCost: can(staff.role, "catalog.cost") });
  // Every part of the name is checked above (report from a fixed list, days parsed strictly).
  const name = ["zivan", report, line?.toLowerCase(), report === "restock" || report === "never-sold" ? pkDate.format(new Date()) : `${period.firstDay}-to-${period.lastDay}`]
    .filter(Boolean)
    .join("-");
  return new Response(toCsv(sheet.header, sheet.rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
