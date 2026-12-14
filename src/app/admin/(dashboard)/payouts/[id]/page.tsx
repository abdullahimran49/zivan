import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Notice } from "@/components/admin/form";
import { courierLabel } from "@/lib/admin/order-flow";
import { getPayout } from "@/lib/admin/payouts";
import { formatPKR } from "@/lib/money";
import { orderCode } from "@/lib/pakistan";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Payout" };

const day = new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeZone: "Asia/Karachi" });

export default async function PayoutPage({ params, searchParams }: PageProps<"/admin/payouts/[id]">) {
  await requireStaff("orders.manage");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const payout = await getPayout(id);
  if (!payout) notFound();
  return (
    <div className="max-w-3xl">
      <Link href="/admin/payouts" className="inline-flex min-h-11 items-center gap-2 text-sm text-stone hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden strokeWidth={1.5} /> Courier payouts
      </Link>
      <h1 className="mt-2 font-display text-3xl">
        {courierLabel(payout.courier)} payout {payout.reference}
      </h1>
      <p className="mt-1 text-sm text-stone">
        Received {day.format(payout.receivedAt)} · recorded by {payout.staff.name}
      </p>
      {sp.saved && (
        <div className="mt-6">
          <Notice tone="success">Payout recorded. Its delivered orders are now Cash received.</Notice>
        </div>
      )}

      <dl className="mt-6 space-y-1 border border-line bg-paper p-5 text-sm">
        <Row label="Cash collected" value={formatPKR(payout.cashMinor)} />
        <Row label="Less courier fees" value={`− ${formatPKR(payout.feesMinor)}`} />
        <Row label="Less tax withheld" value={`− ${formatPKR(payout.taxMinor)}`} />
        <Row label="Received" value={formatPKR(payout.amountMinor)} strong />
      </dl>
      {payout.note && <p className="mt-3 text-sm text-stone">{payout.note}</p>}

      <h2 className="mt-10 font-display text-2xl">Parcels</h2>
      {/* Focusable so keyboard users can scroll a wide table on a phone. */}
      <div className="mt-3 overflow-x-auto border-y border-line bg-paper" role="region" aria-label="Parcels settled by this payout" tabIndex={0}>
        <table className="w-full min-w-[32rem] text-sm">
          <caption className="sr-only">Parcels settled by this payout</caption>
          <thead>
            <tr className="border-b border-line text-left text-xs text-stone">
              <th scope="col" className="px-4 py-2 font-normal">Tracking</th>
              <th scope="col" className="px-4 py-2 font-normal">Order</th>
              <th scope="col" className="px-4 py-2 text-right font-normal">Cash</th>
              <th scope="col" className="px-4 py-2 text-right font-normal">Fee</th>
              <th scope="col" className="px-4 py-2 text-right font-normal">Tax</th>
            </tr>
          </thead>
          <tbody>
            {payout.shipments.map((s) => (
              <tr key={s.trackingNumber} className="border-b border-line last:border-0">
                <td className="px-4 py-2 tabular-nums">{s.trackingNumber}</td>
                <td className="px-4 py-2 tabular-nums">
                  <Link href={`/admin/orders/${s.order.id}`} className="underline underline-offset-4">{orderCode(s.order.number)}</Link>
                  {s.returnedAt && <span className="text-stone"> · returned</span>}
                </td>
                <td className="px-4 py-2 text-right tabular-nums">{s.returnedAt ? formatPKR(0) : formatPKR(s.codAmountMinor ?? 0)}</td>
                <td className="px-4 py-2 text-right tabular-nums">{formatPKR(s.feeMinor ?? 0)}</td>
                <td className="px-4 py-2 text-right tabular-nums">{formatPKR(s.withheldTaxMinor ?? 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className={strong ? "text-ink" : "text-stone"}>{label}</dt>
      <dd className={`tabular-nums ${strong ? "font-medium text-ink" : ""}`}>{value}</dd>
    </div>
  );
}
