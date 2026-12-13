import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowLeft } from "lucide-react";
import { PayoutForm } from "@/components/admin/payout-form";
import { courierOptions } from "@/lib/admin/order-flow";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Record a payout" };

export default async function NewPayoutPage() {
  await requireStaff("orders.manage");
  await connection(); // "today" is the day of this request
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
  return (
    <div className="max-w-3xl">
      <Link href="/admin/payouts" className="inline-flex min-h-11 items-center gap-2 text-sm text-stone hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden strokeWidth={1.5} /> Courier payouts
      </Link>
      <h1 className="mt-2 font-display text-3xl">Record a payout</h1>
      <p className="mt-2 text-sm text-stone">Nothing is saved until the report matches the shop&rsquo;s parcels and adds up to the money received.</p>
      <div className="mt-8">
        <PayoutForm couriers={courierOptions.filter((c) => c.value !== "other").map((c) => ({ value: c.value, label: c.label }))} today={today} />
      </div>
    </div>
  );
}
