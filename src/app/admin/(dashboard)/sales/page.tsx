import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Download } from "lucide-react";
import { buttonClass } from "@/components/admin/button-class";
import { SalesChart } from "@/components/admin/sales-chart";
import { courierLabel } from "@/lib/admin/order-flow";
import { change, parseLine, parsePeriod, periodLabels, periodQuery, share, type Line, type Period, type PeriodKey } from "@/lib/admin/report-period";
import { INTEREST_RULES, viewedNotBought } from "@/lib/admin/interest";
import { codOperations, inventory, neverSold, paymentMix, productInterest, productPerformance, refunds, salesBreakdown, salesSeries, summary } from "@/lib/admin/reports";
import { formatPKR } from "@/lib/money";
import { can } from "@/lib/staff/roles";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Sales" };

const num = new Intl.NumberFormat("en-PK");
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const lineName = (l: string) => (l === "SILVER" ? "Silver" : "Fashion");
const methodName: Record<string, string> = { COD: "Cash on delivery", BANK_TRANSFER: "Bank transfer", CARD: "Card", WALLET: "Wallet" };

export default async function SalesPage({ searchParams }: PageProps<"/admin/sales">) {
  const staff = await requireStaff("sales.view");
  const withCost = can(staff.role, "catalog.cost");
  const sp = await searchParams;
  const { period, error } = parsePeriod({ period: one(sp.period), from: one(sp.from), to: one(sp.to) });
  const line = parseLine(one(sp.line));

  const [totals, series, breakdown, payments, products, unsold, stock, cod, interest, refunded] = await Promise.all([
    summary(period, line),
    salesSeries(period, line),
    salesBreakdown(period, line),
    paymentMix(period),
    productPerformance(period, line, withCost, 20),
    neverSold(line, 20),
    inventory(line, withCost),
    codOperations(period),
    productInterest(period, line, 1000),
    refunds(period),
  ]);
  const { current: now, previous: before } = totals;
  const query = periodQuery(period, line);
  const exportHref = (report: string) => `/admin/sales/export/${report}?${query}`;
  const compareLabel = period.key === "today" ? "yesterday" : `the ${period.days} days before`;
  const totalLine = breakdown.byLine.reduce((s, l) => s + l.sales, 0);
  const totalPayments = payments.reduce((s, p) => s + p.orders, 0);
  const unbought = viewedNotBought(interest);

  return (
    <>
      <h1 className="font-display text-3xl">Sales</h1>
      <Filters period={period} line={line} />
      {error && (
        <p role="alert" className="mt-4 border border-alert bg-paper px-4 py-3 text-sm text-alert">
          {error} Showing the last 7 days.
        </p>
      )}
      <p className="mt-4 text-sm text-stone">
        {describe(period)}
        {line ? ` · ${lineName(line)} pieces only` : " · Both lines"} · compared with {compareLabel}.
      </p>

      <ul aria-label="Headline numbers" className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Tile label="Sales" value={formatPKR(now.sales)} now={now.sales} before={before.sales} hint="Pieces sold, without delivery fees or cancelled orders" />
        <Tile label="Orders" value={num.format(now.orders)} now={now.orders} before={before.orders} />
        <Tile label="Average order" value={formatPKR(now.aov)} now={now.aov} before={before.aov} />
        <Tile label="Delivered" value={formatPKR(now.delivered)} now={now.delivered} before={before.delivered} hint="Sales the customer received and paid for" />
        <Tile label="Visitors" value={now.visitors === null ? "—" : num.format(now.visitors)} now={now.visitors ?? 0} before={before.visitors ?? 0} hint={now.visitors === null ? "No visit data yet" : undefined} hideChange={now.visitors === null} />
        <Tile label="Conversion" value={now.conversion === null ? "—" : `${now.conversion}%`} hint={now.conversion === null ? "Orders per 100 visitors, once visits are logged" : "Orders per 100 visitors"} hideChange />
        <Tile label="Came back" value={num.format(now.returned)} now={now.returned} before={before.returned} hint="Refused or undeliverable" lowerIsBetter />
        <Tile label="Cancelled" value={num.format(now.cancelled)} now={now.cancelled} before={before.cancelled} lowerIsBetter />
      </ul>

      <Section title={period.bucket === "day" ? "Sales by day" : "Sales by month"} exportHref={exportHref("sales")}>
        <SalesChart points={series} title={`Sales by ${period.bucket}, ${describe(period)}`} />
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="By line" exportHref={exportHref("lines")}>
          {breakdown.byLine.length === 0 ? (
            <Empty />
          ) : (
            <ul className="space-y-4">
              {breakdown.byLine.map((l) => (
                <li key={l.line} className="text-sm">
                  <div className="flex justify-between gap-4">
                    <span>{lineName(l.line)}</span>
                    <span className="tabular-nums">
                      {formatPKR(l.sales)} · {share(l.sales, totalLine)}%
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 bg-ivory" aria-hidden>
                    <div className={`h-2 rounded-r-sm ${l.line === "SILVER" ? "bg-steel" : "bg-gold"}`} style={{ width: `${share(l.sales, totalLine)}%` }} />
                  </div>
                  <span className="mt-1 block text-xs text-stone">
                    {num.format(l.units)} pieces in {num.format(l.orders)} {l.orders === 1 ? "order" : "orders"}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-xs text-stone">Both lines, whatever line is chosen above.</p>
        </Section>

        <Section title="Payment" exportHref={null}>
          {payments.length === 0 ? (
            <Empty />
          ) : (
            <dl className="space-y-2 text-sm">
              {payments.map((p) => (
                <Row key={p.method} label={methodName[p.method] ?? p.method} value={`${num.format(p.orders)} · ${share(p.orders, totalPayments)}%`} />
              ))}
            </dl>
          )}
          <dl className="mt-4 space-y-2 border-t border-line pt-4 text-sm">
            <Row label="Exchange and refund requests" value={num.format(refunded.requests)} />
            <Row label={`Refunded (${num.format(refunded.count)})`} value={formatPKR(refunded.amount)} />
          </dl>
          <p className="mt-4 text-xs text-stone">Card, JazzCash, Easypaisa and Raast arrive with online payments (Phase 2).</p>
        </Section>
      </div>

      <Section title="By category" exportHref={exportHref("categories")}>
        <Table
          label="Sales by category"
          head={["Category", "Line", "Pieces", "Sales"]}
          numeric={[2, 3]}
          rows={breakdown.byCategory.map((c) => [c.category, lineName(c.line), num.format(c.units), formatPKR(c.sales)])}
        />
      </Section>

      <Section title="Bestsellers" exportHref={exportHref("products")} note={withCost ? "Margin shows where every piece sold had a cost price entered." : undefined}>
        <Table
          label="Bestsellers"
          head={["Piece", "Line", "Sold", "Sales", "In stock", "Sell-through", ...(withCost ? ["Margin"] : [])]}
          numeric={[2, 3, 4, 5, 6]}
          rows={products.map((p) => [
            p.productId ? <Link href={`/admin/products/${p.productId}`} className="underline-offset-4 hover:underline">{p.name}</Link> : `${p.name} (removed)`,
            lineName(p.line),
            num.format(p.units),
            formatPKR(p.sales),
            p.stock === null ? "—" : num.format(p.stock),
            p.sellThrough === null ? "—" : `${p.sellThrough}%`,
            ...(withCost ? [p.margin === null ? "—" : `${p.margin}%`] : []),
          ])}
        />
      </Section>

      <Section title="Most viewed" exportHref={exportHref("viewed")} note="Visitors who opened each piece, from the shop's own visit log, and the share of them who then ordered it. Pieces many people look at but few buy may need better photos, a clearer price or more sizes.">
        <Table
          label="Most viewed"
          head={["Piece", "Line", "Visitors", "Added to bag", "Viewers who bought", "Pieces sold"]}
          numeric={[2, 3, 4, 5]}
          rows={interest.slice(0, 20).map((p) => [
            <Link key={p.productId} href={`/admin/products/${p.productId}`} className="underline-offset-4 hover:underline">{p.name}</Link>,
            lineName(p.line),
            num.format(p.viewers),
            num.format(p.adds),
            `${p.boughtPct}%`,
            num.format(p.sold),
          ])}
        />
      </Section>

      <Section
        title="Viewed a lot, rarely bought"
        exportHref={exportHref("viewed-unsold")}
        note={`Pieces at least ${INTEREST_RULES.minViewers} visitors opened, which fewer than half as many of them ordered as the shop's average (${unbought.averagePct}% of viewers order). "Missed" is how many more would have ordered at the average rate. Better photos, a clearer price, more sizes or a closer look at the description often help.`}
      >
        {unbought.rows.length === 0 ? (
          <p className="text-sm text-stone">Nothing stands out in this period.</p>
        ) : (
          <Table
            label="Viewed a lot, rarely bought"
            head={["Piece", "Line", "Visitors", "Added to bag", "Ordered", "At the average", "Missed"]}
            numeric={[2, 3, 4, 5, 6]}
            rows={unbought.rows.slice(0, 20).map((p) => [
              <Link key={p.productId} href={`/admin/products/${p.productId}`} className="underline-offset-4 hover:underline">{p.name}</Link>,
              lineName(p.line),
              num.format(p.viewers),
              num.format(p.adds),
              num.format(p.buyers),
              num.format(p.expected),
              num.format(p.missed),
            ])}
          />
        )}
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Stock" exportHref={exportHref("restock")}>
          <dl className="space-y-2 text-sm">
            <Row label="Pieces in stock" value={num.format(stock.units)} />
            <Row label="Value at selling price" value={formatPKR(stock.atPrice)} />
            {stock.atCost !== null && <Row label="Value at cost" value={formatPKR(stock.atCost)} />}
            {stock.uncostedUnits ? <Row label="Pieces without a cost price" value={num.format(stock.uncostedUnits)} /> : null}
            {line !== "FASHION" && <Row label="Silver in stock" value={`${stock.silverGrams.toLocaleString("en-PK")} g`} />}
          </dl>
          <h3 className="mt-6 text-sm">Restock soon</h3>
          <p className="text-xs text-stone">Sizes with 3 or fewer left that sold in the last 30 days, and sizes sold out.</p>
          <Table
            label="Restock soon"
            head={["Piece", "Left", "Sold, 30 days", "Lasts about"]}
            numeric={[1, 2, 3]}
            rows={stock.restock.slice(0, 15).map((r) => [
              <Link key={r.variantId} href={`/admin/products/${r.productId}`} className="underline-offset-4 hover:underline">
                {r.name}
                {r.size ? `, size ${r.size}` : ""}
              </Link>,
              num.format(r.stock),
              num.format(r.sold),
              r.stock === 0 ? "Sold out" : r.daysLeft === null ? "—" : `${r.daysLeft} days`,
            ])}
          />
        </Section>

        <Section title="Never sold" exportHref={exportHref("never-sold")}>
          <p className="text-xs text-stone">Live pieces with no order yet, oldest first.</p>
          <Table
            label="Never sold"
            head={["Piece", "Line", "In stock", "Live since"]}
            numeric={[2]}
            rows={unsold.map((p) => [
              <Link key={p.id} href={`/admin/products/${p.id}`} className="underline-offset-4 hover:underline">{p.name}</Link>,
              lineName(p.line),
              num.format(p.stock),
              new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeZone: "Asia/Karachi" }).format(p.createdAt),
            ])}
          />
        </Section>
      </div>

      <Section title="Cash on delivery" exportHref={exportHref("cod-cities")}>
        <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <Tile label="Confirmed" value={cod.decided ? `${share(cod.confirmed, cod.decided)}%` : "—"} hint={`${num.format(cod.confirmed)} of ${num.format(cod.decided)} orders no longer waiting`} hideChange />
          <Tile label="Time to ship" value={cod.shipHours === null ? "—" : `${cod.shipHours} h`} hint="Order placed to booked with the courier" hideChange />
          <Tile label="Cash with couriers" value={formatPKR(cod.cashPending.amount)} hint={`${num.format(cod.cashPending.orders)} delivered orders not yet paid out, any date`} hideChange />
          <Tile label="Fees on returns" value={formatPKR(cod.returnFees)} hint="Courier fees paid on parcels that came back" hideChange />
        </ul>
        <div className="mt-6 grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
          <div>
            <h3 className="text-sm">By city</h3>
            <Table
              label="Cash on delivery by city"
              head={["City", "Delivered", "Came back", "Return rate"]}
              numeric={[1, 2, 3]}
              rows={cod.byCity.map((c) => [c.city, num.format(c.delivered), num.format(c.returned), `${share(c.returned, c.delivered + c.returned)}%`])}
            />
          </div>
          <div>
            <h3 className="text-sm">By courier</h3>
            <Table
              label="Cash on delivery by courier"
              head={["Courier", "Delivered", "Came back", "Return rate"]}
              numeric={[1, 2, 3]}
              rows={cod.byCourier.map((c) => [courierLabel(c.courier), num.format(c.delivered), num.format(c.returned), `${share(c.returned, c.delivered + c.returned)}%`])}
            />
          </div>
        </div>
      </Section>
    </>
  );
}

function describe(period: Period) {
  const fmt = new Intl.DateTimeFormat("en-PK", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const d = (day: string) => fmt.format(new Date(`${day}T00:00:00Z`));
  return period.firstDay === period.lastDay ? `${periodLabels[period.key]}, ${d(period.firstDay)}` : `${d(period.firstDay)} to ${d(period.lastDay)}`;
}

function Filters({ period, line }: { period: Period; line: Line }) {
  const presets: PeriodKey[] = ["today", "7d", "30d", "month"];
  const linkFor = (params: Record<string, string>) => {
    const q = periodQuery(period, line);
    for (const [k, v] of Object.entries(params)) {
      if (v) q.set(k, v);
      else q.delete(k);
    }
    if (params.period && params.period !== "custom") {
      q.delete("from");
      q.delete("to");
    }
    return `/admin/sales?${q}`;
  };
  const chip = (active: boolean) => `flex min-h-11 items-center whitespace-nowrap border px-3 text-sm ${active ? "border-ink bg-ink text-paper" : "border-line bg-paper text-ink hover:border-ink"}`;
  return (
    <div className="mt-6 flex flex-col gap-4 lg:flex-row lg:flex-wrap lg:items-end">
      <nav aria-label="Period">
        <ul className="flex flex-wrap gap-2">
          {presets.map((key) => (
            <li key={key}>
              <Link href={linkFor({ period: key })} aria-current={period.key === key ? "true" : undefined} className={chip(period.key === key)}>
                {periodLabels[key]}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <form className="flex flex-wrap items-end gap-2" aria-label="Custom dates">
        <input type="hidden" name="period" value="custom" />
        {line && <input type="hidden" name="line" value={line} />}
        <label className="text-xs text-stone">
          From
          <input type="date" name="from" required min="2024-01-01" defaultValue={period.firstDay} className="mt-1 block min-h-11 border border-line bg-paper px-2 text-base text-ink focus:border-ink focus:outline-none" />
        </label>
        <label className="text-xs text-stone">
          To
          <input type="date" name="to" required min="2024-01-01" defaultValue={period.lastDay} className="mt-1 block min-h-11 border border-line bg-paper px-2 text-base text-ink focus:border-ink focus:outline-none" />
        </label>
        <button type="submit" className={buttonClass(period.key === "custom" ? "solid" : "outline", "px-4")}>Show</button>
      </form>
      <nav aria-label="Line" className="lg:ml-auto">
        <ul className="flex gap-2">
          {([["", "Both lines"], ["SILVER", "Silver"], ["FASHION", "Fashion"]] as const).map(([value, label]) => (
            <li key={label}>
              <Link href={linkFor({ line: value })} aria-current={(line ?? "") === value ? "true" : undefined} className={chip((line ?? "") === value)}>
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

function Tile({ label, value, now = 0, before = 0, hint, hideChange, lowerIsBetter }: { label: string; value: string; now?: number; before?: number; hint?: string; hideChange?: boolean; lowerIsBetter?: boolean }) {
  const pct = change(now, before);
  const worse = pct !== null && pct !== 0 && (pct < 0) !== Boolean(lowerIsBetter);
  return (
    <li className="border border-line bg-paper p-4 sm:p-5">
      <span className="block text-sm text-stone">{label}</span>
      <span className="mt-2 block font-display text-2xl tabular-nums sm:text-3xl">{value}</span>
      {!hideChange && (
        <span className={`mt-1 flex items-center gap-1 text-xs ${worse ? "text-alert" : "text-stone"}`}>
          {pct === null ? (
            "New this period"
          ) : pct === 0 ? (
            "No change"
          ) : (
            <>
              {pct > 0 ? <ArrowUpRight className="h-3.5 w-3.5" aria-hidden /> : <ArrowDownRight className="h-3.5 w-3.5" aria-hidden />}
              {pct > 0 ? "Up" : "Down"} {Math.abs(pct)}%
            </>
          )}
        </span>
      )}
      {hint && <span className="mt-1 block text-xs text-stone">{hint}</span>}
    </li>
  );
}

function Section({ title, exportHref, note, children }: { title: string; exportHref: string | null; note?: string; children: ReactNode }) {
  const id = `sec-${title.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <section aria-labelledby={id} className="mt-6 min-w-0 border border-line bg-paper p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="font-display text-2xl">{title}</h2>
        {exportHref && (
          <a href={exportHref} className="inline-flex min-h-11 items-center gap-2 text-sm underline underline-offset-4" download>
            <Download className="h-4 w-4" aria-hidden strokeWidth={1.5} /> Download CSV<span className="sr-only">: {title}</span>
          </a>
        )}
      </div>
      {note && <p className="mt-1 text-xs text-stone">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Table({ label, head, rows, numeric = [] }: { label: string; head: string[]; rows: ReactNode[][]; numeric?: number[] }) {
  if (rows.length === 0) return <Empty />;
  // Scrolls sideways on phones, so it takes keyboard focus (WCAG 2.1.1) and is named for screen readers.
  return (
    <div className="mt-2 overflow-x-auto" tabIndex={0} role="region" aria-label={`${label}, scrolls sideways`}>
      <table className="w-full min-w-[28rem] text-sm">
        <caption className="sr-only">{label}</caption>
        <thead>
          <tr className="border-b border-line text-left text-stone">
            {head.map((h, i) => (
              <th key={h} scope="col" className={`py-2 pr-3 font-normal last:pr-0 ${numeric.includes(i) ? "text-right" : ""}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, r) => (
            <tr key={r} className="border-b border-line last:border-0">
              {cells.map((c, i) =>
                i === 0 ? (
                  <th key={i} scope="row" className="py-2 pr-3 text-left font-normal">{c}</th>
                ) : (
                  <td key={i} className={`py-2 pr-3 last:pr-0 ${numeric.includes(i) ? "text-right tabular-nums" : ""}`}>{c}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-stone">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

function Empty() {
  return <p className="text-sm text-stone">Nothing in this period.</p>;
}
