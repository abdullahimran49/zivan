import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Wordmark } from "@/components/brand/logo";
import { PrintButton } from "@/components/admin/print-button";
import { ordersForSlips } from "@/lib/admin/orders";
import { contactFrom } from "@/lib/contact";
import { EXCHANGE_RULES } from "@/lib/exchanges/rules";
import { formatPKR } from "@/lib/money";
import { getStoreSettings } from "@/lib/settings";
import { orderCode } from "@/lib/pakistan";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Packing slips" };

const day = new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeZone: "Asia/Karachi" });

/**
 * Packing slips, one per page: the given orders (?ids=a,b), or every confirmed order waiting to be
 * packed. Gift orders leave prices off the slip (client question S13). The customer's phone number
 * is not printed: the courier's airway bill carries it.
 */
export default function SlipsPage({ searchParams }: PageProps<"/admin/print/slips">) {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-stone">Loading…</p>}>
      <Slips searchParams={searchParams} />
    </Suspense>
  );
}

async function Slips({ searchParams }: Pick<PageProps<"/admin/print/slips">, "searchParams">) {
  const staff = await requireStaff("orders.view");
  const raw = (await searchParams).ids;
  const ids = (Array.isArray(raw) ? raw.join(",") : (raw ?? "")).split(",").map((s) => s.trim()).filter((s) => /^[a-z0-9]{1,40}$/.test(s));
  const [orders, { shop }] = await Promise.all([ordersForSlips(staff, ids), getStoreSettings()]);
  const contact = contactFrom(shop);

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-8 print:max-w-none print:p-0">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4 print:hidden">
        <h1 className="font-display text-3xl">
          {orders.length} packing {orders.length === 1 ? "slip" : "slips"}
        </h1>
        <div className="flex items-center gap-4">
          <Link href="/admin/orders?queue=pack" className="min-h-11 py-3 text-sm underline underline-offset-4">Back to orders</Link>
          {orders.length > 0 && <PrintButton />}
        </div>
      </div>
      {orders.length === 0 && <p className="text-sm text-stone">No orders to pack right now.</p>}

      {orders.map((o) => {
        const pieces = o.items.reduce((n, i) => n + i.quantity, 0);
        const prices = !o.giftWrap;
        return (
          <article key={o.id} aria-label={`Packing slip ${orderCode(o.number)}`} className="mb-8 break-after-page border border-line bg-paper p-8 print:mb-0 print:border-0 print:p-10">
            <header className="flex items-start justify-between gap-6 border-b border-ink pb-5">
              <Wordmark className="w-28" />
              <div className="text-right text-sm">
                <p className="font-display text-2xl tabular-nums">{orderCode(o.number)}</p>
                <p className="text-stone">{day.format(o.createdAt)}</p>
                {o.shipments[0]?.trackingNumber && <p className="text-stone">Tracking {o.shipments[0].trackingNumber}</p>}
              </div>
            </header>

            <section className="mt-6 text-sm">
              <h2 className="label text-stone">Deliver to</h2>
              <address className="mt-2 not-italic leading-relaxed">
                {o.shipName}
                <br />
                {o.shipLine1}
                {o.shipLine2 && (
                  <>
                    <br />
                    {o.shipLine2}
                  </>
                )}
                <br />
                {[o.shipArea, o.shipCity].filter(Boolean).join(", ")}
              </address>
            </section>

            <table className="mt-6 w-full text-sm">
              <caption className="sr-only">Pieces in this order</caption>
              <thead>
                <tr className="border-b border-line text-left text-stone">
                  <th scope="col" className="py-2 font-normal">Piece</th>
                  <th scope="col" className="py-2 font-normal">SKU</th>
                  <th scope="col" className="py-2 pl-4 text-right font-normal">Qty</th>
                  {prices && <th scope="col" className="py-2 pl-4 text-right font-normal">Price</th>}
                  <th scope="col" className="w-20 py-2 pl-4 text-right font-normal">Packed</th>
                </tr>
              </thead>
              <tbody>
                {o.items.map((item) => (
                  <tr key={item.id} className="border-b border-line">
                    <td className="py-3">
                      {item.name}
                      {item.variantLabel && <span className="block text-xs text-stone">{item.variantLabel}</span>}
                    </td>
                    <td className="py-3 tabular-nums">{item.sku}</td>
                    <td className="py-3 pl-4 text-right tabular-nums">{item.quantity}</td>
                    {prices && <td className="py-3 pl-4 text-right tabular-nums">{formatPKR(item.lineTotalMinor)}</td>}
                    <td className="py-3 pl-4 text-right" aria-label="Tick when packed">
                      <span className="inline-block h-4 w-4 border border-ink" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <p className="mt-3 text-sm text-stone">{pieces} {pieces === 1 ? "piece" : "pieces"} in total</p>
            {prices ? (
              <p className="mt-4 text-right text-base">
                Cash to collect: <strong className="tabular-nums">{formatPKR(o.totalMinor - o.advanceMinor)}</strong>
              </p>
            ) : (
              <div className="mt-6 border-l-2 border-gold pl-4 text-sm">
                <p className="label text-stone">Gift. Prices left off. Pack in the gift box</p>
                {o.giftNote && <p className="mt-2 whitespace-pre-line font-display text-xl">{o.giftNote}</p>}
              </div>
            )}

            <footer className="mt-10 border-t border-line pt-4 text-xs text-stone">
              <p>
                Thank you for shopping with us. Unworn pieces can be exchanged within {EXCHANGE_RULES.windowDays} days of delivery from your order page.
                {contact.whatsapp ? ` Questions? WhatsApp us on ${contact.whatsapp.display}.` : " Message us on WhatsApp for help."}
              </p>
              {shop.returnAddress && (
                <p className="mt-3">
                  If undelivered, return to: <span className="whitespace-pre-line text-ink">{shop.returnAddress}</span>
                </p>
              )}
            </footer>
          </article>
        );
      })}
    </main>
  );
}
