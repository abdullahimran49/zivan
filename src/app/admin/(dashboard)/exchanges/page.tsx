import type { Metadata } from "next";
import Link from "next/link";
import { ageLabel } from "@/lib/admin/order-flow";
import { exchangeCounts, listExchanges } from "@/lib/exchanges/exchanges";
import { exchangeQueues, isExchangeQueue, reasonLabels, type ExchangeQueue } from "@/lib/exchanges/rules";
import { formatPKR } from "@/lib/money";
import { orderCode } from "@/lib/pakistan";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Exchanges" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function ExchangesPage({ searchParams }: PageProps<"/admin/exchanges">) {
  await requireStaff("orders.manage");
  const sp = await searchParams;
  const asked = one(sp.queue);
  const queue: ExchangeQueue = isExchangeQueue(asked) ? asked : "requested";
  const [counts, { rows, total, page, pages }] = await Promise.all([exchangeCounts(), listExchanges(queue, Number(one(sp.page)) || 1)]);
  const now = new Date();
  const pageHref = (p: number) => `/admin/exchanges?queue=${queue}&page=${p}`;

  return (
    <>
      <h1 className="font-display text-3xl">Exchanges and refunds</h1>

      <nav aria-label="Exchange queues" className="mt-6 border-b border-line">
        <ul className="-mb-px flex gap-1 overflow-x-auto">
          {(Object.keys(exchangeQueues) as ExchangeQueue[]).map((key) => (
            <li key={key}>
              <Link
                href={`/admin/exchanges?queue=${key}`}
                aria-current={key === queue ? "page" : undefined}
                className={`flex min-h-11 items-center gap-2 whitespace-nowrap border-b-2 px-3 text-sm ${key === queue ? "border-gold text-ink" : "border-transparent text-stone hover:text-ink"}`}
              >
                {exchangeQueues[key].label}
                <span className="tabular-nums text-xs">{counts[key]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <p className="mt-6 text-sm text-stone" role="status">
        {total === 0 ? `Nothing in ${exchangeQueues[queue].label}.` : `${total} ${total === 1 ? "request" : "requests"}`}
      </p>

      {rows.length > 0 && (
        <ul className="mt-3 divide-y divide-line border-y border-line bg-paper">
          {rows.map((e) => {
            const pieces = e.items.map((i) => `${i.orderItem.name}${i.quantity > 1 ? ` × ${i.quantity}` : ""}`).join(", ");
            return (
              <li key={e.id}>
                <Link href={`/admin/exchanges/${e.id}`} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-ivory md:grid-cols-[8rem_2fr_1fr_8rem_auto]">
                  <span className="font-medium tabular-nums">{orderCode(e.order.number)}</span>
                  <span className="text-right text-sm tabular-nums md:order-last">{formatPKR(e.creditMinor)}</span>
                  <span className="min-w-0 text-sm">
                    <span className="block truncate">{pieces}</span>
                    <span className="block text-xs text-stone">
                      {e.order.shipName} · {e.order.shipCity}
                    </span>
                  </span>
                  <span className="text-sm">
                    <span className="label border border-line px-2 py-1 text-[10px] text-stone">{e.isRefund ? "Refund" : "Exchange"}</span>
                    <span className="mt-1 block text-xs text-stone">{reasonLabels[e.reasonCode]}</span>
                  </span>
                  <span className="text-xs text-stone md:text-sm">{ageLabel(e.createdAt, now)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="mt-6 flex items-center justify-between text-sm">
          {page > 1 ? <Link href={pageHref(page - 1)} className="min-h-11 py-3 underline underline-offset-4">Previous</Link> : <span />}
          <span className="text-stone">Page {page} of {pages}</span>
          {page < pages ? <Link href={pageHref(page + 1)} className="min-h-11 py-3 underline underline-offset-4">Next</Link> : <span />}
        </nav>
      )}
    </>
  );
}
