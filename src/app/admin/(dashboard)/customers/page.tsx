import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { buttonClass } from "@/components/admin/button-class";
import { CustomerTags } from "@/components/admin/customer-tags";
import { customerCounts, listCustomers, tagsInUse } from "@/lib/admin/customers";
import { allTags, CUSTOMER_FILTERS, CUSTOMER_RULES, parseCustomerQuery, successText, type CustomerFilter, type CustomerQuery } from "@/lib/customers";
import { formatPKR } from "@/lib/money";
import { formatPkMobile } from "@/lib/pakistan";
import { can } from "@/lib/staff/roles";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Customers" };

const filterLabels: Record<CustomerFilter, string> = { all: "All", vip: "VIP", repeat: "Repeat", risky: "Risky", blocked: "No cash on delivery" };
const sortLabels: Record<CustomerQuery["sort"], string> = { recent: "Last order", spent: "Spent", orders: "Orders", name: "Name" };
const day = new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeZone: "Asia/Karachi" });

export default async function CustomersPage({ searchParams }: PageProps<"/admin/customers">) {
  const staff = await requireStaff("customers.view");
  const query = parseCustomerQuery(await searchParams);
  const [counts, { rows, total, page, pages }, tags] = await Promise.all([customerCounts(), listCustomers(query), tagsInUse()]);
  const href = (change: Partial<Record<keyof CustomerQuery, string>>) => {
    const next = { q: query.q, filter: query.filter === "all" ? "" : query.filter, sort: query.sort === "recent" ? "" : query.sort, tag: query.tag ?? "", page: "", ...change };
    const qs = new URLSearchParams(Object.entries(next).filter(([, v]) => v));
    return `/admin/customers${qs.size ? `?${qs}` : ""}`;
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-3xl">Customers</h1>
        {can(staff.role, "customers.privacy") && (
          <a href="/admin/customers/export" className={buttonClass("outline")} download>
            <Download className="h-4 w-4" aria-hidden strokeWidth={1.5} /> Download all (CSV)
          </a>
        )}
      </div>
      <p className="mt-3 max-w-2xl text-sm text-stone">
        Everyone who has ordered, with what they spent on delivered orders (less refunds) and how often their parcels arrive.
        VIP: {formatPKR(CUSTOMER_RULES.vipSpentMinor)} spent or {CUSTOMER_RULES.vipOrders} delivered orders. Repeat: {CUSTOMER_RULES.repeatOrders} or more delivered.
        Risky: a refused parcel, cash on delivery off, or under {CUSTOMER_RULES.riskySuccessBelow * 100}% delivered.
      </p>

      <nav aria-label="Which customers" className="mt-6 border-b border-line">
        <ul className="-mb-px flex gap-1 overflow-x-auto">
          {CUSTOMER_FILTERS.map((key) => (
            <li key={key}>
              <Link
                href={href({ filter: key === "all" ? "" : key })}
                aria-current={key === query.filter ? "page" : undefined}
                className={`flex min-h-11 items-center gap-2 whitespace-nowrap border-b-2 px-3 text-sm ${key === query.filter ? "border-gold text-ink" : "border-transparent text-stone hover:text-ink"}`}
              >
                {filterLabels[key]}
                <span className="tabular-nums text-xs">{counts[key]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <form role="search" aria-label="Find customers" className="mt-6 flex flex-wrap items-end gap-3">
        {query.filter !== "all" && <input type="hidden" name="filter" value={query.filter} />}
        <div className="w-full max-w-md">
          <label className="sr-only" htmlFor="q">Name, phone or email</label>
          <input
            id="q"
            name="q"
            type="search"
            defaultValue={query.q}
            maxLength={60}
            placeholder="Name, phone or email"
            className="min-h-11 w-full border border-line bg-paper px-3 text-base focus:border-ink focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor="sort" className="mb-1 block text-xs text-stone">Sort by</label>
          <select id="sort" name="sort" defaultValue={query.sort} className="min-h-11 border border-line bg-paper px-3 text-base focus:border-ink focus:outline-none">
            {Object.entries(sortLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        {tags.length > 0 && (
          <div>
            <label htmlFor="tag" className="mb-1 block text-xs text-stone">Your tag</label>
            <select id="tag" name="tag" defaultValue={query.tag ?? ""} className="min-h-11 border border-line bg-paper px-3 text-base focus:border-ink focus:outline-none">
              <option value="">Any</option>
              {tags.map((t) => <option key={t.tag} value={t.tag}>{t.tag} ({t.n})</option>)}
            </select>
          </div>
        )}
        <button type="submit" className={buttonClass("outline")}>Show</button>
      </form>

      <p className="mt-6 text-sm text-stone" role="status">
        {total === 0 ? (query.q || query.tag ? "No customers match." : "No customers here yet.") : `${total} ${total === 1 ? "customer" : "customers"}`}
      </p>

      {rows.length > 0 && (
        <ul className="mt-3 divide-y divide-line border-y border-line bg-paper">
          {rows.map((c) => (
            <li key={c.id}>
              <Link href={`/admin/customers/${c.id}`} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-ivory md:grid-cols-[2fr_1.2fr_1fr_8rem]">
                <span className="min-w-0">
                  <span className="block truncate text-ink">{c.name ?? "No name given"}</span>
                  <span className="block text-xs text-stone tabular-nums">
                    {formatPkMobile(c.phone)}
                    {c.city ? ` · ${c.city}` : ""}
                  </span>
                </span>
                <span className="text-right text-sm tabular-nums md:order-last">
                  {formatPKR(c.spentMinor)}
                  <span className="block text-xs text-stone">{c.orders} {c.orders === 1 ? "order" : "orders"}</span>
                </span>
                <span className="text-xs text-stone md:text-sm">
                  {successText(c)}
                  {c.lastOrderAt && <span className="block text-xs">Last order {day.format(c.lastOrderAt)}</span>}
                </span>
                <CustomerTags tags={allTags(c, c.tags)} />
              </Link>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="mt-6 flex items-center justify-between text-sm">
          {page > 1 ? <Link href={href({ page: String(page - 1) })} className="min-h-11 py-3 underline underline-offset-4">Previous</Link> : <span />}
          <span className="text-stone">Page {page} of {pages}</span>
          {page < pages ? <Link href={href({ page: String(page + 1) })} className="min-h-11 py-3 underline underline-offset-4">Next</Link> : <span />}
        </nav>
      )}
    </>
  );
}
