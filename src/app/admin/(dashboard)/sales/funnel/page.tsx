import type { Metadata } from "next";
import { describe, Empty, Filters, ReportTabs, Section, Table } from "@/components/admin/report-parts";
import { biggestDrop, funnelFor, sourceRows, type Device } from "@/lib/admin/insights";
import { parsePeriod, periodQuery } from "@/lib/admin/report-period";
import { funnelCounts, marketingSources } from "@/lib/admin/reports";
import { formatPKR } from "@/lib/money";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Funnel and marketing" };

const num = new Intl.NumberFormat("en-PK");
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const pct = (v: number | null) => (v === null ? "—" : `${v}%`);

/** Where shoppers drop off on the way to an order, and which sources bring buyers who accept delivery. */
export default async function FunnelPage({ searchParams }: PageProps<"/admin/sales/funnel">) {
  await requireStaff("sales.view");
  const sp = await searchParams;
  const { period, error } = parsePeriod({ period: one(sp.period), from: one(sp.from), to: one(sp.to) });
  const [counts, { visits, orders }] = await Promise.all([funnelCounts(period), marketingSources(period)]);
  const query = periodQuery(period, null);
  const exportHref = (report: string) => `/admin/sales/export/${report}?${query}`;
  const devices: { key: Device; label: string }[] = [
    { key: "all", label: "All devices" },
    { key: "mobile", label: "Phones" },
    { key: "desktop", label: "Computers" },
  ];
  const all = funnelFor(counts, "all");
  const drop = biggestDrop(all);
  const sources = sourceRows(visits, orders);

  return (
    <>
      <h1 className="font-display text-3xl">Sales</h1>
      <ReportTabs current="/admin/sales/funnel" query={query} />
      <Filters period={period} line={null} path="/admin/sales/funnel" showLine={false} />
      {error && (
        <p role="alert" className="mt-4 border border-alert bg-paper px-4 py-3 text-sm text-alert">
          {error} Showing the last 7 days.
        </p>
      )}
      <p className="mt-4 text-sm text-stone">{describe(period)} · Both lines.</p>

      <Section title="Funnel" exportHref={exportHref("funnel")} note="Visitors are browsers in the shop's own visit log (people who ask not to be tracked are not counted). A visitor counts at each step they reached in the period.">
        {all[0].visitors === 0 ? (
          <Empty>No visits logged in this period.</Empty>
        ) : (
          <>
            {drop && (
              <p className="mb-4 text-sm text-ink">
                Most visitors are lost between <strong>{drop.from.toLowerCase()}</strong> and <strong>{drop.to.toLowerCase()}</strong>: {drop.kept}% go on.
              </p>
            )}
            <ol className="space-y-3">
              {all.map((s) => (
                <li key={s.type} className="text-sm">
                  <div className="flex justify-between gap-4">
                    <span>{s.label}</span>
                    <span className="tabular-nums">
                      {num.format(s.visitors)}
                      {s.ofFirst !== null && <span className="text-stone"> · {pct(s.ofFirst)} of visitors</span>}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 bg-ivory" aria-hidden>
                    <div className="h-2 rounded-r-sm bg-steel" style={{ width: `${Math.min(100, s.ofFirst ?? 100)}%` }} />
                  </div>
                  {s.ofPrevious !== null && <span className="mt-1 block text-xs text-stone">{pct(s.ofPrevious)} of the step before</span>}
                </li>
              ))}
            </ol>
            <h3 className="mt-8 font-display text-xl">By device</h3>
            <Table
              label="Funnel by device"
              head={["Step", ...devices.map((d) => d.label)]}
              numeric={[1, 2, 3]}
              rows={all.map((s, i) => [s.label, ...devices.map((d) => {
                const step = funnelFor(counts, d.key)[i];
                return `${num.format(step.visitors)}${step.ofPrevious !== null ? ` (${pct(step.ofPrevious)})` : ""}`;
              })])}
            />
          </>
        )}
      </Section>

      <Section title="Marketing by source" exportHref={exportHref("sources")} note="Where visitors and orders came from: social links, Google, WhatsApp, or typed in directly. Delivered means the customer accepted the parcel; a source whose orders are refused costs two delivery fees each.">
        <Table
          label="Visitors and orders by source"
          head={["Source", "Visitors", "Orders", "Conversion", "Sales", "Average order", "Delivered"]}
          numeric={[1, 2, 3, 4, 5, 6]}
          rows={sources.map((s) => [s.label, num.format(s.visitors), num.format(s.orders), pct(s.conversion), formatPKR(s.sales), s.orders ? formatPKR(s.aov) : "—", pct(s.successRate)])}
        />
      </Section>
    </>
  );
}
