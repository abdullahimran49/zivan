import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Check, CheckCircle2, Landmark, Package, RefreshCcw, Star, XCircle } from "lucide-react";
import { ClearBag } from "@/components/bag/clear-bag";
import { ButtonLink } from "@/components/ui/button-link";
import { courierLabel } from "@/lib/admin/order-flow";
import { contactFrom, whatsappLink } from "@/lib/contact";
import { exchangesForShopper } from "@/lib/exchanges/exchanges";
import { exchangeStatusLabels, reasonLabels, type ExchangeStatus } from "@/lib/exchanges/rules";
import { formatPKR } from "@/lib/money";
import { addressHidden, ORDER_PRIVACY, shownPhone } from "@/lib/order-privacy";
import { getOrderForShopper, verifyOrderToken } from "@/lib/orders";
import { reviewablesForShopper } from "@/lib/reviews/reviews";
import { getCodRules, getStoreSettings } from "@/lib/settings";
import { daysFor, daysText } from "@/lib/store-settings";
import { ratingText, REVIEW_RULES } from "@/lib/reviews/rules";
import { orderCode } from "@/lib/pakistan";

/** Private: only someone holding the signed link sees the order. Never indexed, never cached. */
export const metadata: Metadata = {
  title: "Your order",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const longDate = new Intl.DateTimeFormat("en-PK", { day: "numeric", month: "long", timeZone: "Asia/Karachi" });

/** What the customer sees of the order's progress (staff statuses folded into five steps). */
const progress = ["Placed", "Confirmed", "Packed", "On its way", "Delivered"] as const;
const stepOf: Record<string, number> = { NEW: 0, CONFIRMED: 1, PACKED: 2, BOOKED: 3, IN_TRANSIT: 3, DELIVERED: 4, CASH_RECEIVED: 4 };

/** Within half an hour of checkout (the page is dynamic, so this runs per request). */
function placedRecently(createdAt: Date) {
  return Date.now() - createdAt.getTime() < 30 * 60_000;
}

export default function OrderPage({ params, searchParams }: PageProps<"/order/[token]">) {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-10 md:px-10 md:pb-28 md:pt-16">
      <Suspense fallback={<p className="py-16 text-center text-sm text-stone">Loading your order…</p>}>
        <OrderDetails params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function OrderDetails({ params, searchParams }: Pick<PageProps<"/order/[token]">, "params" | "searchParams">) {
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

  // Only straight after checkout: a later visit (from Track order) must not empty a new bag.
  const query = await searchParams;
  const justPlaced = query.placed === "1" && placedRecently(order.createdAt);
  const justReviewed = query.reviewed === "1";
  const shipment = order.shipments[0];
  const step = stepOf[order.status];
  const first = order.shipName.split(" ")[0];
  // The link never expires and may be forwarded: long after the order is finished it shows only the city.
  const hideAddress = addressHidden({ status: order.status, createdAt: order.createdAt, deliveredAt: shipment?.deliveredAt });
  const days = daysText(daysFor(order.shipCity, (await getStoreSettings()).delivery));
  const closed = order.status === "CANCELLED" || order.status === "RETURNED_TO_ORIGIN";
  // The advance (if any) is part of the total, paid before dispatch; the rider collects the rest.
  const cash = order.totalMinor - order.advanceMinor;
  const advanceStatus = order.advanceMinor > 0 ? order.payments[0]?.status : undefined;
  const advanceDue = advanceStatus === "PENDING" && order.status === "NEW";

  return (
    <>
      {justPlaced && <ClearBag />}
      <div className="text-center">
        {closed ? <XCircle className="mx-auto h-10 w-10 text-stone" strokeWidth={1} aria-hidden /> : <CheckCircle2 className="mx-auto h-10 w-10 text-gold" strokeWidth={1} aria-hidden />}
        <p className="label mt-6 text-stone">Order {orderCode(order.number)}</p>
        <h1 className="mt-3 font-display text-4xl font-light text-ink md:text-5xl">
          {order.status === "NEW" ? `Thank you, ${first}` : closed ? "This order is closed" : step === 4 ? "Delivered" : step === 3 ? "On its way" : "Being prepared"}
        </h1>
        <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-stone">
          {order.status === "NEW" && (
            <>
              We will call or message {shownPhone(order)} to confirm your order, then send it out. Delivery takes {days} working days. Pay the rider {formatPKR(cash)} in cash when it arrives.
            </>
          )}
          {(order.status === "CONFIRMED" || order.status === "PACKED") && <>Your order is confirmed and being packed. Pay the rider {formatPKR(cash)} in cash when it arrives.</>}
          {step === 3 && <>With {courierLabel(shipment?.courier ?? "")}. Pay the rider {formatPKR(cash)} in cash when it arrives.</>}
          {step === 4 && shipment?.deliveredAt && <>Delivered on {longDate.format(shipment.deliveredAt)}. We hope you love it.</>}
          {order.status === "CANCELLED" &&
            (advanceStatus === "PAID" ? (
              <>This order was cancelled. We will send your {formatPKR(order.advanceMinor)} advance back to you. Message us on WhatsApp if you have any questions.</>
            ) : advanceStatus === "REFUNDED" ? (
              <>This order was cancelled and your {formatPKR(order.advanceMinor)} advance has been sent back to you.</>
            ) : (
              <>This order was cancelled. Nothing is owed. Message us if you think this is a mistake.</>
            ))}
          {order.status === "RETURNED_TO_ORIGIN" && <>The parcel came back to us. Message us on WhatsApp if you would still like it.</>}
        </p>
      </div>

      {advanceDue && (
        <Suspense fallback={null}>
          <AdvanceDue orderCodeText={orderCode(order.number)} advanceMinor={order.advanceMinor} cashMinor={cash} />
        </Suspense>
      )}

      {!closed && (
        <ol aria-label="Order progress" className="mt-10 grid grid-cols-5 gap-1 text-center text-xs">
          {progress.map((label, i) => (
            <li key={label} aria-current={i === step ? "step" : undefined} className={i <= step ? "text-ink" : "text-stone"}>
              <span className={`mx-auto flex h-7 w-7 items-center justify-center rounded-full border ${i <= step ? "border-ink bg-ink text-paper" : "border-line bg-paper"}`}>
                {i < step || (i === step && step === 4) ? <Check className="h-3.5 w-3.5" aria-hidden /> : <span aria-hidden>{i + 1}</span>}
              </span>
              <span className="mt-2 block">
                {label}
                <span className="sr-only">{i < step ? ", done" : i === step ? ", current step" : ", to come"}</span>
              </span>
            </li>
          ))}
        </ol>
      )}

      {shipment?.trackingNumber && step === 3 && (
        <p className="mt-6 flex items-center justify-center gap-2 text-sm text-ink">
          <Package className="h-4 w-4 text-gold" strokeWidth={1.5} aria-hidden />
          {courierLabel(shipment.courier)} tracking number <span className="font-medium tabular-nums">{shipment.trackingNumber}</span>
        </p>
      )}

      {step === 4 && (
        <Suspense fallback={null}>
          <Exchanges orderId={order.id} token={decoded} />
        </Suspense>
      )}

      {step === 4 && (
        <Suspense fallback={null}>
          <Reviews orderId={order.id} token={decoded} justReviewed={justReviewed} />
        </Suspense>
      )}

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
              <dt className="text-stone">{order.discountName ?? "Discount"}</dt>
              <dd className="text-ink">−{formatPKR(order.discountMinor)}</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt className="text-stone">Delivery{order.discountName && order.discountMinor === 0 && order.shippingMinor === 0 ? ` (${order.discountName})` : ""}</dt>
            <dd className="text-ink">{order.shippingMinor === 0 ? "Free" : formatPKR(order.shippingMinor)}</dd>
          </div>
          {order.advanceMinor > 0 ? (
            <>
              <div className="flex justify-between border-t border-line pt-3">
                <dt className="text-ink">Total</dt>
                <dd className="text-ink">{formatPKR(order.totalMinor)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-stone">Advance, by bank transfer or wallet{order.payments[0]?.status === "PAID" ? " (received)" : ""}</dt>
                <dd className="text-ink">−{formatPKR(order.advanceMinor)}</dd>
              </div>
              <div className="flex justify-between text-base">
                <dt className="text-ink">Cash on delivery</dt>
                <dd className="text-ink">{formatPKR(cash)}</dd>
              </div>
            </>
          ) : (
            <div className="flex justify-between border-t border-line pt-3 text-base">
              <dt className="text-ink">Total, cash on delivery</dt>
              <dd className="text-ink">{formatPKR(order.totalMinor)}</dd>
            </div>
          )}
        </dl>
      </section>

      <section aria-labelledby="address" className="mt-10">
        <h2 id="address" className="font-display text-2xl text-ink">Delivering to</h2>
        <address className="mt-3 text-sm not-italic leading-relaxed text-ink">
          {hideAddress ? first : order.shipName}
          <br />
          {!hideAddress && (
            <>
              {order.shipLine1}
              <br />
              {order.shipArea && (
                <>
                  {order.shipArea}
                  <br />
                </>
              )}
            </>
          )}
          {order.shipCity}
        </address>
        {hideAddress && <p className="mt-3 text-sm text-stone">We hide the full address {ORDER_PRIVACY.addressDays} days after an order is finished, to protect your privacy.</p>}
        {order.giftWrap && <p className="mt-3 text-sm text-stone">Gift wrapped, with your note.</p>}
      </section>

      <div className="mt-12 flex flex-wrap justify-center gap-3">
        <ButtonLink href="/">Continue shopping</ButtonLink>
        <ButtonLink href="/contact" variant="outline">Questions? Contact us</ButtonLink>
      </div>
      <p className="mt-6 text-center text-xs text-stone">Keep this page&apos;s link to see your order again, or find it any time with Track order.</p>
    </>
  );
}

/** How to pay the advance delivery fee: the shop's payment details and a WhatsApp link for the receipt. */
async function AdvanceDue({ orderCodeText, advanceMinor, cashMinor }: { orderCodeText: string; advanceMinor: number; cashMinor: number }) {
  const [cod, settings] = await Promise.all([getCodRules(), getStoreSettings()]);
  const { whatsapp } = contactFrom(settings.shop);
  const receipt = `Assalam o alaikum, here is the advance receipt for my ZIVAN order ${orderCodeText}.`;
  return (
    <section aria-labelledby="advance" className="mt-10 border border-ink bg-ivory p-5 md:p-6">
      <h2 id="advance" className="flex items-center gap-2 font-display text-2xl text-ink">
        <Landmark className="h-5 w-5 text-gold" strokeWidth={1.5} aria-hidden /> Pay {formatPKR(advanceMinor)} in advance
      </h2>
      <p className="mt-3 text-sm leading-relaxed text-ink">
        For this order we ask for {formatPKR(advanceMinor)} first, by bank transfer or wallet. It is part of your total, so you pay the rider {formatPKR(cashMinor)} on delivery. We send your
        order out once the advance arrives.
      </p>
      {cod.advanceInstructions ? (
        <p className="mt-4 whitespace-pre-line border-l-2 border-gold pl-4 text-sm text-ink">{cod.advanceInstructions}</p>
      ) : (
        <p className="mt-4 text-sm text-stone">Message us and we will send you the account details.</p>
      )}
      <p className="mt-4 text-sm text-stone">Please write {orderCodeText} in the payment note, then send us the receipt.</p>
      {whatsapp && (
        <a
          href={whatsappLink(whatsapp.e164, receipt)}
          target="_blank"
          rel="noopener noreferrer"
          className="label mt-5 inline-flex min-h-12 items-center justify-center border border-ink px-8 text-ink transition-colors duration-300 hover:bg-ink hover:text-paper"
        >
          Send the receipt on WhatsApp<span className="sr-only"> (opens WhatsApp)</span>
        </a>
      )}
    </section>
  );
}

const shopperStatus: Record<ExchangeStatus, (e: { isRefund: boolean; pickupTracking: string | null }) => string> = {
  REQUESTED: () => "We have your request. We will message you within a working day to arrange collection.",
  APPROVED: (e) => `A courier will collect the piece${e.pickupTracking ? ` (pickup ${e.pickupTracking})` : ""}. Please pack it in its box.`,
  RECEIVED: (e) => (e.isRefund ? "The piece is back with us. We are sending your refund." : "The piece is back with us. We are preparing your replacement."),
  COMPLETED: () => "Done.",
  REJECTED: () => "We could not accept this request.",
};

async function Exchanges({ orderId, token }: { orderId: string; token: string }) {
  await io(); // the 7-day window is read against the time of this request
  const { exchanges, window } = await exchangesForShopper(orderId);
  const open = exchanges.find((e) => e.status === "REQUESTED" || e.status === "APPROVED" || e.status === "RECEIVED");
  const href = `/order/${encodeURIComponent(token)}/exchange`;
  return (
    <section aria-labelledby="exchanges" className="mt-12 border border-line bg-ivory p-5 md:p-6">
      <h2 id="exchanges" className="flex items-center gap-2 font-display text-2xl text-ink">
        <RefreshCcw className="h-5 w-5 text-gold" strokeWidth={1.5} aria-hidden /> Exchanges and refunds
      </h2>
      {exchanges.length > 0 && (
        <ul className="mt-4 space-y-4">
          {exchanges.map((e) => (
            <li key={e.id} className="border-t border-line pt-4 text-sm">
              <p className="text-ink">
                {e.isRefund ? "Refund" : "Exchange"}: {e.items.map((i) => `${i.orderItem.name}${i.orderItem.variantLabel ? `, ${i.orderItem.variantLabel.toLowerCase()}` : ""}${i.quantity > 1 ? ` × ${i.quantity}` : ""}`).join("; ")}
                <span className="label ml-2 text-stone">{exchangeStatusLabels[e.status as ExchangeStatus]}</span>
              </p>
              <p className="mt-1 text-stone">{reasonLabels[e.reasonCode]}{e.wanted ? ` · Would like: ${e.wanted}` : ""}</p>
              <p className="mt-2 text-ink">{shopperStatus[e.status as ExchangeStatus](e)}</p>
              {e.status === "REJECTED" && e.rejectReason && <p className="mt-1 text-stone">{e.rejectReason}</p>}
              {e.status === "COMPLETED" && e.refundMinor && e.refundedAt && (
                <p className="mt-1 text-stone">Refunded {formatPKR(e.refundMinor)} on {longDate.format(e.refundedAt)}.</p>
              )}
              {e.status === "COMPLETED" && e.isRefund && !e.refundMinor && (
                <p className="mt-1 text-stone">The delivery fee was as much as the pieces were worth, so there was nothing to refund.</p>
              )}
              {e.replacementOrder && <p className="mt-1 text-stone">Your replacement is order {orderCode(e.replacementOrder.number)}.</p>}
            </li>
          ))}
        </ul>
      )}
      {!open && window.open && window.closesAt && (
        <div className="mt-4">
          <p className="text-sm text-stone">Unworn pieces can be exchanged or refunded until {longDate.format(window.closesAt)}.</p>
          <Link href={href} className="label mt-4 inline-flex min-h-12 items-center justify-center border border-ink px-8 text-ink transition-colors duration-300 hover:bg-ink hover:text-paper">
            Exchange or return a piece
          </Link>
        </div>
      )}
      {!open && !window.open && window.closesAt && exchanges.length === 0 && (
        <p className="mt-4 text-sm text-stone">The 7 days for exchanges closed on {longDate.format(window.closesAt)}. Message us on WhatsApp if something is wrong with your piece.</p>
      )}
    </section>
  );
}

/** "Review your pieces": a link per piece, or what became of the review already written. */
async function Reviews({ orderId, token, justReviewed }: { orderId: string; token: string; justReviewed: boolean }) {
  await io(); // the review window is read against the time of this request
  const found = await reviewablesForShopper(orderId);
  if (!found) return null;
  const { items, window } = found;
  const anyReviewed = items.some((i) => i.review);
  if (!window.open && !anyReviewed) return null;
  return (
    <section aria-labelledby="reviews" className="mt-12 border-t border-line pt-8">
      <h2 id="reviews" className="flex scroll-mt-28 items-center gap-2 font-display text-2xl text-ink">
        <Star className="h-5 w-5 text-gold" strokeWidth={1.5} aria-hidden /> Review your pieces
      </h2>
      {justReviewed && (
        <p role="status" className="mt-4 border border-line bg-ivory px-4 py-3 text-sm text-ink">
          Thank you for your review. It will appear on the shop once we have checked it.
        </p>
      )}
      {window.open && window.closesAt && <p className="mt-2 text-sm text-stone">Tell other shoppers what you think, until {longDate.format(window.closesAt)}.</p>}
      <ul className="mt-4 divide-y divide-line border-y border-line">
        {items.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 py-4 text-sm">
            <div className="min-w-0">
              <p className="text-ink">{i.name}</p>
              {i.variantLabel && <p className="text-xs text-stone">{i.variantLabel}</p>}
            </div>
            {i.review ? (
              <p className="text-xs text-stone">
                <span className="sr-only">You rated it {ratingText(i.review.rating)}. </span>
                <span aria-hidden>{"★".repeat(i.review.rating)}</span>
                {" · "}
                {i.review.status === "PUBLISHED" ? "Your review is live" : i.review.status === "PENDING" ? "Thank you, we are checking it" : "Not shown on the shop"}
              </p>
            ) : i.canReview ? (
              <Link href={`/order/${encodeURIComponent(token)}/review/${i.id}`} className="label inline-flex min-h-11 items-center border border-ink px-5 text-ink transition-colors duration-300 hover:bg-ink hover:text-paper">
                Write a review<span className="sr-only"> of {i.name}</span>
              </Link>
            ) : (
              <p className="text-xs text-stone">{window.open ? "No longer in the shop" : `Reviews closed ${REVIEW_RULES.windowDays} days after delivery`}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
