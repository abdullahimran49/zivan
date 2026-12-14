import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ExchangeForm } from "@/components/exchanges/exchange-form";
import { ButtonLink } from "@/components/ui/button-link";
import { db } from "@/lib/db";
import { exchangesForShopper } from "@/lib/exchanges/exchanges";
import { openStatuses, requestable, type ExchangeStatus } from "@/lib/exchanges/rules";
import { formatPKR } from "@/lib/money";
import { verifyOrderToken } from "@/lib/orders";
import { orderCode } from "@/lib/pakistan";
import { getStoreSettings } from "@/lib/settings";
import { cityFee } from "@/lib/store-settings";

export const metadata: Metadata = {
  title: "Exchange or return",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function ExchangePage({ params }: PageProps<"/order/[token]/exchange">) {
  return (
    <div className="mx-auto max-w-2xl px-4 pb-20 pt-10 md:px-10 md:pb-28 md:pt-16">
      <Suspense fallback={<p className="py-16 text-center text-sm text-stone">Loading…</p>}>
        <ExchangeRequest params={params} />
      </Suspense>
    </div>
  );
}

async function ExchangeRequest({ params }: Pick<PageProps<"/order/[token]/exchange">, "params">) {
  const { token } = await params;
  let decoded = "";
  try {
    decoded = decodeURIComponent(token);
  } catch {
    notFound();
  }
  const orderId = verifyOrderToken(decoded);
  if (!orderId) notFound();
  await io(); // the 7-day window is read against the time of this request
  const [order, view, settings] = await Promise.all([
    db.order.findUnique({
      where: { id: orderId },
      select: { number: true, status: true, shipCity: true, items: { select: { id: true, name: true, variantLabel: true, quantity: true, unitPriceMinor: true } }, exchanges: { select: { status: true, items: { select: { orderItemId: true, quantity: true } } } } },
    }),
    exchangesForShopper(orderId),
    getStoreSettings(),
  ]);
  if (!order) notFound();
  const back = `/order/${encodeURIComponent(decoded)}`;
  const left = requestable(order.items, order.exchanges.filter((e) => e.status !== "REJECTED").flatMap((e) => e.items));
  const inProgress = order.exchanges.some((e) => openStatuses.includes(e.status as ExchangeStatus));
  const nothingLeft = [...left.values()].every((n) => n === 0);

  const blocked = !view.window.open
    ? order.status === "DELIVERED" || order.status === "CASH_RECEIVED"
      ? "The 7 days for exchanges on this order have passed. Message us on WhatsApp if something is wrong with your piece."
      : "Exchanges open once your order has been delivered."
    : inProgress
      ? "This order already has an exchange in progress. You can follow it on your order page."
      : nothingLeft
        ? "Every piece in this order is already in a request."
        : null;

  return (
    <>
      <p className="label text-stone">
        <Link href={back} className="underline-offset-4 hover:underline">Order {orderCode(order.number)}</Link>
      </p>
      <h1 className="mt-3 font-display text-4xl font-light text-ink md:text-5xl">Exchange or return</h1>
      {blocked ? (
        <>
          <p className="mt-6 text-sm leading-relaxed text-stone">{blocked}</p>
          <ButtonLink href={back} className="mt-8">Back to your order</ButtonLink>
        </>
      ) : (
        <>
          <p className="mt-4 text-sm leading-relaxed text-stone">Tell us what you would like to send back. We reply within a working day to arrange collection.</p>
          <ExchangeForm
            token={decoded}
            fee={formatPKR(cityFee(order.shipCity, settings.delivery))}
            items={order.items.map((i) => ({ id: i.id, name: i.name, variantLabel: i.variantLabel, available: left.get(i.id) ?? 0, price: formatPKR(i.unitPriceMinor) }))}
          />
        </>
      )}
    </>
  );
}
