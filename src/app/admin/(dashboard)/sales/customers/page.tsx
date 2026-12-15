import type { Metadata } from "next";
import Link from "next/link";
import { Empty, ReportTabs, Section, Table } from "@/components/admin/report-parts";
import { addMonths, COHORT_MONTHS, COHORT_SPAN, monthLabel } from "@/lib/admin/insights";
import { pkDay } from "@/lib/admin/report-period";
import { cohorts, customerValue } from "@/lib/admin/reports";
import { formatPKR } from "@/lib/money";
import { can } from "@/lib/staff/roles";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Customers report" };

const num = new Intl.NumberFormat("en-PK");
/** Lifetime value and cohorts: what customers are worth, and how many come back. */
export default async function CustomersReportPage() {
  const staff = await requireStaff("sales.view");
  const seeNames = can(staff.role, "customers.view");
  const thisMonth = pkDay(new Date()).slice(0, 7);
  const [value, table] = await Promise.all([customerValue(), cohorts(addMonths(thisMonth, -(COHORT_MONTHS - 1)), thisMonth, COHORT_SPAN)]);
  const maxBand = Math.max(1, ...value.bands.map((b) => b.customers));

  return (
    <>
      <h1 className="font-display text-3xl">Sales</h1>
      <ReportTabs current="/admin/sales/customers" />
      <p className="mt-6 text-sm text-stone">All time. Customers are counted by mobile number; cancelled orders are left out. Spent is delivered orders, delivery included, less refunds, as on the customers page.</p>

      <ul aria-label="Customer value" className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[
          ["Customers", num.format(value.customers), "With at least one order"],
          ["Average spent", formatPKR(value.average), `Median ${formatPKR(value.median)}`],
          ["Came back", `${value.repeatRate}%`, `${num.format(value.repeat)} ordered twice or more`],
          ["To the second order", value.daysToSecond === null ? "—" : `${value.daysToSecond} days`, "On average, for those who came back"],
        ].map(([label, figure, hint]) => (
          <li key={label} className="border border-line bg-paper p-4 sm:p-5">
            <span className="block text-sm text-stone">{label}</span>
            <span className="mt-2 block font-display text-2xl tabular-nums sm:text-3xl">{figure}</span>
            <span className="mt-1 block text-xs text-stone">{hint}</span>
          </li>
        ))}
      </ul>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Orders per customer" exportHref={null} note={`${value.ordersPerCustomer} ${value.ordersPerCustomer === 1 ? "order" : "orders"} each on average.`}>
          {value.customers === 0 ? (
            <Empty>No orders yet.</Empty>
          ) : (
            <ul className="space-y-3">
              {value.bands.map((b) => (
                <li key={b.label} className="text-sm">
                  <div className="flex justify-between gap-4">
                    <span>{b.label}</span>
                    <span className="tabular-nums">{num.format(b.customers)}</span>
                  </div>
                  <div className="mt-1.5 h-2 bg-ivory" aria-hidden>
                    <div className="h-2 rounded-r-sm bg-steel" style={{ width: `${(b.customers / maxBand) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Top customers" exportHref={null} note="By what they have spent.">
          <Table
            label="Top customers"
            head={["Customer", "Orders", "Spent"]}
            numeric={[1, 2]}
            rows={value.top.map((t) => [
              t.erased ? "Erased customer" : seeNames ? (
                <Link href={`/admin/customers/${t.id}`} className="underline underline-offset-4">
                  {t.name || "No name"}
                </Link>
              ) : (
                "Customer"
              ),
              num.format(t.orders),
              formatPKR(t.spent),
            ])}
          />
        </Section>
      </div>

      <Section
        title="Cohorts"
        exportHref="/admin/sales/export/cohorts"
        note={`Customers grouped by the month of their first order, and the share who ordered again in each month after (blank: not reached yet). Value is delivered sales per customer so far. Last ${COHORT_MONTHS} months.`}
      >
        <Table
          label="Cohorts by first-order month"
          head={["First order", "Customers", ...Array.from({ length: COHORT_SPAN }, (_, i) => `Month ${i + 1}`), "Ever again", "Value each"]}
          numeric={Array.from({ length: COHORT_SPAN + 3 }, (_, i) => i + 1)}
          rows={table.map((r) => [monthLabel(r.cohort), num.format(r.customers), ...r.returned.map((v) => (v === null ? "" : `${v}%`)), `${r.ever}%`, formatPKR(r.valuePerCustomer)])}
        />
      </Section>
    </>
  );
}
