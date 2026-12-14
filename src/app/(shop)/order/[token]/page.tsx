import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CheckCircle2 } from "lucide-react";
import { ClearBag } from "@/components/bag/clear-bag";
import { ButtonLink } from "@/components/ui/button-link";
import { formatPKR } from "@/lib/money";
import { getOrderForShopper, verifyOrderToken } from "@/lib/orders";
import { formatPkMobile, orderCode } from "@/lib/pakistan";

/** Private: only someone holding the signed link sees the order. Never indexed, never cached. */
export const metadata: Metadata = {
  title: "Order placed",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function OrderPage({ params }: PageProps<"/order/[token]">) {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-10 md:px-10 md:pb-28 md:pt-16">
      <Suspense fallback={<p className="py-16 text-center text-sm text-stone">Loading your order…</p>}>
        <OrderDetails params={params} />
      </Suspense>
    </div>
  );
}

async function OrderDetails({ params }: Pick<PageProps<"/order/[token]">, "params">) {
  const { token } = await params;
  let decoded = "";
  try {
    decoded = decodeURIComponent(token);
  } catch {
    notFound(); // malformed %-escape in a hand-edited link
  }
  const orderId = verifyOrderToken(decoded);
  const order = orderId ? await getOrderForShopper(orderId) : null;
  if (!order) notFound();

  return (
    <>
      <ClearBag />
      <div className="text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-gold" strokeWidth={1} aria-hidden />
        <p className="label mt-6 text-stone">Order {orderCode(order.number)}</p>
        <h1 className="mt-3 font-display text-4xl font-light text-ink md:text-5xl">Thank you, {order.shipName.split(" ")[0]}</h1>
        <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-stone">
          We will call or message {formatPkMobile(order.shipPhone)} to confirm your order, then send it out. Delivery takes 2–5 working days. Pay the rider{" "}
          {formatPKR(order.totalMinor)} in cash when it arrives.
        </p>
      </div>

      <section aria-labelledby="items" className="mt-12 border-t border-line pt-8">
        <h2 id="items" className="font-display text-2xl text-ink">What you ordered</h2>
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {order.items.map((i) => (
            <li key={i.id} className="flex justify-between gap-4 py-4 text-sm">
              <div>
                <p className="text-ink">{i.name}</p>
                <p className="text-xs text-stone">{[i.variantLabel, `Qty ${i.quantity}`].filter(Boolean).join(" · ")}</p>
              </div>
              <p className="text-ink">{formatPKR(i.lineTotalMinor)}</p>
            </li>
          ))}
        </ul>
        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-stone">Subtotal</dt>
            <dd className="text-ink">{formatPKR(order.subtotalMinor)}</dd>
          </div>
          {order.discountMinor > 0 && (
            <div className="flex justify-between">
              <dt className="text-stone">Discount</dt>
              <dd className="text-ink">−{formatPKR(order.discountMinor)}</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt className="text-stone">Delivery</dt>
            <dd className="text-ink">{order.shippingMinor === 0 ? "Free" : formatPKR(order.shippingMinor)}</dd>
          </div>
          <div className="flex justify-between border-t border-line pt-3 text-base">
            <dt className="text-ink">Total, cash on delivery</dt>
            <dd className="text-ink">{formatPKR(order.totalMinor)}</dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="address" className="mt-10">
        <h2 id="address" className="font-display text-2xl text-ink">Delivering to</h2>
        <address className="mt-3 text-sm not-italic leading-relaxed text-ink">
          {order.shipName}
          <br />
          {order.shipLine1}
          {order.shipArea && (
            <>
              <br />
              {order.shipArea}
            </>
          )}
          <br />
          {order.shipCity}
        </address>
        {order.giftWrap && <p className="mt-3 text-sm text-stone">Gift wrapped, with your note.</p>}
      </section>

      <div className="mt-12 flex flex-wrap justify-center gap-3">
        <ButtonLink href="/">Continue shopping</ButtonLink>
        <ButtonLink href="/contact" variant="outline">Questions? Contact us</ButtonLink>
      </div>
      <p className="mt-6 text-center text-xs text-stone">Keep this page&apos;s link to see your order again.</p>
    </>
  );
}
