import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { Printer } from "lucide-react";
import { buttonClass } from "@/components/admin/button-class";
import { OrderStatusBadge } from "@/components/admin/order-status";
import { ageLabel, hoursSince, isQueue, ORDER_RULES, queues, queuesFor, type Queue } from "@/lib/admin/order-flow";
import { listOrders, orderCounts } from "@/lib/admin/orders";
import { formatPKR } from "@/lib/money";
import { orderCode } from "@/lib/pakistan";
import { levelFor } from "@/lib/risk";
import { can } from "@/lib/staff/roles";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Orders" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function OrdersPage({ searchParams }: PageProps<"/admin/orders">) {
  const staff = await requireStaff("orders.view");
  const allowed = queuesFor(staff.role);
  if (allowed.length === 0) forbidden();
  const sp = await searchParams;
  const asked = one(sp.queue);
  const queue: Queue = isQueue(asked) && allowed.includes(asked) ? asked : allowed[0];
  const q = one(sp.q);
  const [counts, { rows, total, page, pages }] = await Promise.all([orderCounts(staff), listOrders(staff, queue, q, Number(one(sp.page)) || 1)]);
  const href = (params: Record<string, string>) => `/admin/orders?${new URLSearchParams(Object.entries({ queue, q, ...params }).filter(([, v]) => v))}`;
  const now = new Date();

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-3xl">Orders</h1>
        {queue === "pack" && (counts.pack ?? 0) > 0 && (
          <Link href="/admin/print/slips" target="_blank" className={buttonClass("outline")}>
            <Printer className="h-4 w-4" aria-hidden strokeWidth={1.5} /> Print packing slips
          </Link>
        )}
      </div>

      <nav aria-label="Order queues" className="mt-6 border-b border-line">
        <ul className="-mb-px flex gap-1 overflow-x-auto">
          {allowed.map((key) => (
            <li key={key}>
              <Link
                href={`/admin/orders?queue=${key}`}
                aria-current={key === queue ? "page" : undefined}
                className={`flex min-h-11 items-center gap-2 whitespace-nowrap border-b-2 px-3 text-sm ${key === queue ? "border-gold text-ink" : "border-transparent text-stone hover:text-ink"}`}
              >
                {queues[key].label}
                <span className="tabular-nums text-xs">{counts[key] ?? 0}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <form role="search" aria-label="Find orders" className="mt-6 flex gap-3">
        <input type="hidden" name="queue" value={queue} />
        <label className="sr-only" htmlFor="q">{can(staff.role, "orders.contact") ? "Order number, name or phone" : "Order number or name"}</label>
        <input
          id="q"
          name="q"
          type="search"
          defaultValue={q}
          placeholder={can(staff.role, "orders.contact") ? "Order number, name or phone" : "Order number or name"}
          className="min-h-11 w-full max-w-md border border-line bg-paper px-3 text-base focus:border-ink focus:outline-none"
        />
        <button type="submit" className={buttonClass("outline")}>Find</button>
      </form>

      <p className="mt-6 text-sm text-stone" role="status">
        {total === 0 ? (q ? "No orders match." : `Nothing ${queues[queue].label.toLowerCase()}.`) : `${total} ${total === 1 ? "order" : "orders"}`}
      </p>

      {rows.length > 0 && (
        <ul className="mt-3 divide-y divide-line border-y border-line bg-paper">
          {rows.map((o) => {
            const items = o.items.reduce((n, i) => n + i.quantity, 0);
            const overdue = o.status === "NEW" && hoursSince(o.createdAt, now) >= ORDER_RULES.confirmOverdueHours;
            const late = (o.status === "CONFIRMED" || o.status === "PACKED") && hoursSince(o.createdAt, now) >= ORDER_RULES.notShippedHours;
            return (
              <li key={o.id}>
                <Link href={`/admin/orders/${o.id}`} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-ivory md:grid-cols-[8rem_2fr_1fr_8rem_auto]">
                  <span className="font-medium tabular-nums">{orderCode(o.number)}</span>
                  <span className="text-right text-sm tabular-nums md:order-last">{formatPKR(o.totalMinor)}</span>
                  <span className="min-w-0 text-sm">
                    <span className="block truncate">{o.shipName}</span>
                    <span className="block text-xs text-stone">
                      {o.shipCity} · {items} {items === 1 ? "piece" : "pieces"}
                      {o.closedReason ? ` · ${o.closedReason}` : ""}
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center justify-end gap-2 md:justify-start">
                    {overdue && <Flag>Call overdue</Flag>}
                    {late && <Flag>Not shipped in {ORDER_RULES.notShippedHours} h</Flag>}
                    {o.status === "NEW" && levelFor(o.riskScore) === "high" && <Flag>High risk</Flag>}
                    {o.status === "NEW" && o.advanceMinor > 0 && o.payments.some((p) => p.status === "PENDING") && <span className="label border border-ink px-2 py-1 text-[10px] text-ink">Advance due</span>}
                    {o.status === "CANCELLED" && o.payments.some((p) => p.status === "PAID") && <Flag>Advance to refund</Flag>}
                    {o.callAttempts > 0 && o.status === "NEW" && <span className="text-xs text-stone">Called {o.callAttempts}×</span>}
                    {o.giftWrap && <span className="label border border-line px-2 py-1 text-[10px] text-stone">Gift</span>}
                    {(queue === "transit" || queue === "closed") && <OrderStatusBadge status={o.status} />}
                  </span>
                  <span className="text-xs text-stone md:text-sm">{ageLabel(o.createdAt, now)}</span>
                </Link>
              </li>
            );
          })}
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

function Flag({ children }: { children: React.ReactNode }) {
  return <span className="label border border-alert px-2 py-1 text-[10px] text-alert">{children}</span>;
}
