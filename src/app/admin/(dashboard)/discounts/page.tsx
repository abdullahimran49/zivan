import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { buttonClass } from "@/components/admin/button-class";
import { Notice } from "@/components/admin/form";
import { listDiscounts } from "@/lib/admin/discounts";
import { offerText, statusOf } from "@/lib/discounts";
import { formatPKR } from "@/lib/money";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Discounts" };

const lineName = { SILVER: "Silver line", FASHION: "Fashion line" } as const;

export default async function DiscountsPage({ searchParams }: PageProps<"/admin/discounts">) {
  await requireStaff("discounts.manage");
  const sp = await searchParams;
  const archived = sp.show === "archived";
  const rows = await listDiscounts({ archived });
  const now = new Date();

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-3xl">Discounts</h1>
        <Link href="/admin/discounts/new" className={buttonClass("solid")}>
          <Plus className="h-4 w-4" aria-hidden strokeWidth={1.5} /> New discount
        </Link>
      </div>
      <p className="mt-3 max-w-2xl text-sm text-stone">
        Codes shoppers type at checkout, and automatic sales. Each order gets one discount: the one that saves the shopper most. Free delivery over a set amount is in{" "}
        <Link href="/admin/settings/delivery" className="underline underline-offset-4">delivery settings</Link>.
      </p>
      {sp.deleted && (
        <div className="mt-4">
          <Notice tone="success">Discount deleted.</Notice>
        </div>
      )}
      <nav aria-label="Which discounts" className="mt-6 flex gap-6 text-sm">
        <Link href="/admin/discounts" aria-current={!archived ? "page" : undefined} className={`min-h-11 py-3 ${!archived ? "border-b-2 border-gold text-ink" : "text-stone hover:text-ink"}`}>Current</Link>
        <Link href="/admin/discounts?show=archived" aria-current={archived ? "page" : undefined} className={`min-h-11 py-3 ${archived ? "border-b-2 border-gold text-ink" : "text-stone hover:text-ink"}`}>Archived</Link>
      </nav>

      {rows.length === 0 ? (
        <p className="mt-4 border border-dashed border-line px-4 py-10 text-center text-sm text-stone">
          {archived ? "No archived discounts." : "No discounts yet. Create a code or an automatic sale."}
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-line border-y border-line bg-paper">
          {rows.map((d) => {
            const status = statusOf(d, now, d.uses);
            const covers = d.kind === "FREE_SHIPPING" ? "Whole order" : d.line ? lineName[d.line] : d.collection ? d.collection.name : "Every piece";
            return (
              <li key={d.id} className="grid gap-2 px-3 py-4 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-6">
                <div className="min-w-0">
                  <Link href={`/admin/discounts/${d.id}`} className="text-ink underline-offset-4 hover:underline">{d.name}</Link>
                  <p className="mt-0.5 text-sm text-stone">
                    {d.code ? <span className="font-medium text-ink">{d.code}</span> : "Automatic"} · {offerText(d)} · {covers}
                    {d.minSubtotalMinor ? ` · from ${formatPKR(d.minSubtotalMinor)}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
                  <span className="text-stone">
                    {d.uses} {d.uses === 1 ? "order" : "orders"}
                    {d.usageLimit ? ` of ${d.usageLimit}` : ""} · {formatPKR(d.savedMinor)} saved
                  </span>
                  <span className={`label border px-2 py-1 text-[0.65rem] ${status === "Active" ? "border-ink text-ink" : "border-line text-stone"}`}>{status}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
