import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass } from "@/components/admin/button-class";
import { courierLabel } from "@/lib/admin/order-flow";
import { payoutsOverview } from "@/lib/admin/payouts";
import { formatPKR } from "@/lib/money";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Courier payouts" };

const day = new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeZone: "Asia/Karachi" });

export default async function PayoutsPage() {
  await requireStaff("orders.manage");
  const { payouts, pending } = await payoutsOverview();
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-3xl">Courier payouts</h1>
        <Link href="/admin/payouts/new" className={buttonClass("solid")}>Record a payout</Link>
      </div>
      <p className="mt-2 max-w-2xl text-sm text-stone">
        Couriers pay the cash they collect, less their fees and the tax they withhold. Record each payment with the courier&rsquo;s report: its parcels move to Cash received, and their fees and tax
        are kept for the sales dashboard.
      </p>

      <section aria-labelledby="owed-heading" className="mt-6 border border-line bg-paper p-5">
        <h2 id="owed-heading" className="label text-stone">Still with the couriers</h2>
        <p className="mt-2 font-display text-3xl tabular-nums">{formatPKR(pending.amountMinor)}</p>
        <p className="mt-1 text-sm text-stone">
          {pending.orders === 0 ? "Nothing delivered is waiting for a payout." : (
            <>
              {pending.orders} delivered {pending.orders === 1 ? "order" : "orders"} not paid out yet.{" "}
              <Link href="/admin/orders?queue=cash" className="underline underline-offset-4">See them</Link>
            </>
          )}
        </p>
      </section>

      <h2 className="mt-10 font-display text-2xl">Recorded</h2>
      {payouts.length === 0 ? (
        <p className="mt-3 text-sm text-stone">No payouts recorded yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-line border-y border-line bg-paper">
          {payouts.map((p) => (
            <li key={p.id}>
              <Link href={`/admin/payouts/${p.id}`} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-ivory md:grid-cols-[8rem_1fr_8rem_8rem]">
                <span className="text-sm tabular-nums">{day.format(p.receivedAt)}</span>
                <span className="text-right text-sm font-medium tabular-nums md:order-last">{formatPKR(p.amountMinor)}</span>
                <span className="min-w-0 text-sm">
                  {courierLabel(p.courier)} · {p.reference}
                  <span className="block text-xs text-stone">
                    {p._count.shipments} {p._count.shipments === 1 ? "parcel" : "parcels"} · fees {formatPKR(p.feesMinor)} · tax {formatPKR(p.taxMinor)}
                  </span>
                </span>
                <span className="hidden text-right text-sm text-stone tabular-nums md:block">cash {formatPKR(p.cashMinor)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
