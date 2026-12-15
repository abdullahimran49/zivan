import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Download } from "lucide-react";
import { buttonClass } from "@/components/admin/button-class";
import { change, periodLabels, periodQuery, type Line, type Period, type PeriodKey } from "@/lib/admin/report-period";

/**
 * Building blocks of the sales reports (/admin/sales and its tabs): the period and line filters,
 * headline tiles, sections with a CSV link, and tables that scroll sideways on phones.
 */

/** The report pages, as tabs above each. */
const TABS = [
  { href: "/admin/sales", label: "Overview" },
  { href: "/admin/sales/funnel", label: "Funnel and marketing" },
  { href: "/admin/sales/customers", label: "Customers" },
] as const;

export function ReportTabs({ current, query }: { current: (typeof TABS)[number]["href"]; query?: URLSearchParams }) {
  return (
    <nav aria-label="Reports" className="mt-4 overflow-x-auto">
      <ul className="flex gap-6 border-b border-line">
        {TABS.map((t) => (
          <li key={t.href}>
            <Link
              href={query && t.href !== "/admin/sales/customers" ? `${t.href}?${query}` : t.href}
              aria-current={current === t.href ? "page" : undefined}
              className={`label -mb-px flex min-h-11 items-center whitespace-nowrap border-b-2 ${current === t.href ? "border-gold text-ink" : "border-transparent text-stone hover:text-ink"}`}
            >
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function describe(period: Period) {
  const fmt = new Intl.DateTimeFormat("en-PK", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const d = (day: string) => fmt.format(new Date(`${day}T00:00:00Z`));
  return period.firstDay === period.lastDay ? `${periodLabels[period.key]}, ${d(period.firstDay)}` : `${d(period.firstDay)} to ${d(period.lastDay)}`;
}

export function Filters({ period, line, path = "/admin/sales", showLine = true }: { period: Period; line: Line; path?: string; showLine?: boolean }) {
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
    return `${path}?${q}`;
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
      {showLine && (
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
      )}
    </div>
  );
}

export function Tile({ label, value, now = 0, before = 0, hint, hideChange, lowerIsBetter }: { label: string; value: string; now?: number; before?: number; hint?: string; hideChange?: boolean; lowerIsBetter?: boolean }) {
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

export function Section({ title, exportHref, note, children }: { title: string; exportHref: string | null; note?: string; children: ReactNode }) {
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

export function Table({ label, head, rows, numeric = [] }: { label: string; head: string[]; rows: ReactNode[][]; numeric?: number[] }) {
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

export function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-stone">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

export function Empty({ children = "Nothing in this period." }: { children?: ReactNode }) {
  return <p className="text-sm text-stone">{children}</p>;
}
