import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ExchangeNextStep } from "@/components/admin/exchange-desk";
import { courierLabel, statusLabels } from "@/lib/admin/order-flow";
import { getExchange } from "@/lib/exchanges/exchanges";
import { exchangeStatusLabels, exchangeWindow, reasonLabels, refundMethodLabels, settlement, shopAtFault } from "@/lib/exchanges/rules";
import { formatPKR } from "@/lib/money";
import { formatPkMobile, orderCode } from "@/lib/pakistan";
import { getStoreSettings } from "@/lib/settings";
import { cityFee } from "@/lib/store-settings";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Exchange" };

const when = new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" });
const ID = /^[a-z0-9]{10,40}$/;

export default async function ExchangePage({ params }: PageProps<"/admin/exchanges/[id]">) {
  await requireStaff("orders.manage");
  const { id } = await params;
  if (!ID.test(id)) notFound();
  const [e, settings] = await Promise.all([getExchange(id), getStoreSettings()]);
  if (!e) notFound();

  const window = exchangeWindow(e.deliveredAt, e.createdAt);
  const replacementValue = e.replacementOrder?.subtotalMinor;
  const settled = e.isRefund || replacementValue !== undefined ? settlement({ ...e, replacementMinor: replacementValue }) : null;
  const items = e.items.map((i) => ({ id: i.id, label: `${i.orderItem.name}${i.orderItem.variantLabel ? `, ${i.orderItem.variantLabel}` : ""} × ${i.quantity}` }));

  return (
    <>
      <Link href={`/admin/exchanges?queue=${e.status === "COMPLETED" ? "done" : e.status.toLowerCase()}`} className="inline-flex min-h-11 items-center gap-2 text-sm text-stone hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden strokeWidth={1.5} /> Exchanges
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-3xl">{e.isRefund ? "Refund" : "Exchange"} on {orderCode(e.order.number)}</h1>
        <span className="label border border-line px-2 py-1 text-[10px] text-ink">{exchangeStatusLabels[e.status]}</span>
      </div>
      <p className="mt-1 text-sm text-stone">
        Asked {when.format(e.createdAt)} by {e.requestedBy === "customer" ? "the customer, on the website" : "staff, from WhatsApp"}
        {!window.open && e.requestedBy !== "customer" ? " (after the 7 days)" : ""}
      </p>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_22rem] lg:items-start">
        <div className="space-y-6 lg:sticky lg:top-24 lg:col-start-2 lg:row-start-1">
          <Card title="Next step">
            <ExchangeNextStep
              id={e.id}
              status={e.status}
              isRefund={e.isRefund}
              hasReplacement={!!e.replacementOrder}
              refundDue={e.refundDue}
              shopAtFault={shopAtFault(e.reasonCode)}
              fee={formatPKR(cityFee(e.order.shipCity, settings.delivery))}
              wanted={e.wanted}
              items={items}
              closedNote={e.status === "REJECTED" ? `Declined: ${e.rejectReason ?? ""}` : `Closed ${e.closedAt ? when.format(e.closedAt) : ""}.`}
            />
          </Card>

          <Card title="Money">
            <dl className="space-y-1 text-sm">
              <Row label="Value of the pieces" value={formatPKR(e.creditMinor)} />
              <Row label="Delivery" value={e.status === "REQUESTED" ? "Decided on approval" : e.shopPaysDelivery ? "ZIVAN pays" : formatPKR(e.feeMinor)} />
              {replacementValue !== undefined && <Row label="Replacement" value={formatPKR(replacementValue)} />}
              {settled && e.status !== "REQUESTED" && settled.customerPays > 0 && <Row label="Customer pays on delivery" value={formatPKR(settled.customerPays)} strong />}
              {settled && e.status !== "REQUESTED" && settled.refund > 0 && <Row label="To refund" value={formatPKR(settled.refund)} strong />}
              {e.isRefund && e.status === "COMPLETED" && e.refundMinor === null && <Row label="Refund" value="Nothing owed" strong />}
              {e.refundMinor !== null && <Row label="Refunded" value={formatPKR(e.refundMinor)} strong />}
            </dl>
            {e.refundMinor !== null && (
              <div className="mt-4 space-y-1 border-t border-line pt-4 text-sm">
                <p>
                  {e.refundMethod ? refundMethodLabels[e.refundMethod] : ""} · {e.refundReference} · {e.refundedAt ? when.format(e.refundedAt) : ""}
                </p>
                {e.refundProof && (
                  <a href={`/admin/exchanges/${e.id}/proof`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline underline-offset-4">
                    Open the receipt
                  </a>
                )}
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-6 lg:col-start-1 lg:row-start-1">
          <Card title="Request">
            <ul className="divide-y divide-line">
              {e.items.map((i) => (
                <li key={i.id} className="flex items-start justify-between gap-4 py-3 text-sm">
                  <span className="min-w-0">
                    <span className="block">{i.orderItem.name}</span>
                    <span className="block text-xs text-stone">
                      {[i.orderItem.variantLabel, i.orderItem.sku].filter(Boolean).join(" · ")} · {i.quantity} of {i.orderItem.quantity}
                      {e.receivedAt ? (i.restocked ? " · back in stock" : " · kept out of stock") : ""}
                    </span>
                  </span>
                  <span className="tabular-nums">{formatPKR(i.orderItem.unitPriceMinor * i.quantity)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-3 space-y-2 border-t border-line pt-3 text-sm">
              <Row label="Reason" value={reasonLabels[e.reasonCode]} />
              {e.wanted && <Row label="Would like" value={e.wanted} />}
            </dl>
            {e.reason && e.reason !== reasonLabels[e.reasonCode] && <Quote label="In their words">{e.reason}</Quote>}
            {e.inspectionNote && <Quote label="Found on return">{e.inspectionNote}</Quote>}
          </Card>

          <Card title="Order">
            <dl className="space-y-1 text-sm">
              <Row label="Order" value={orderCode(e.order.number)} />
              <Row label="Customer" value={`${e.order.shipName}, ${e.order.shipCity}`} />
              <Row label="Delivered" value={e.deliveredAt ? when.format(e.deliveredAt) : "—"} />
              {e.pickupTracking && <Row label="Pickup" value={`${courierLabel(e.pickupCourier ?? "")} ${e.pickupTracking}`} />}
              {e.receivedAt && <Row label="Received back" value={when.format(e.receivedAt)} />}
            </dl>
            <p className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
              <Link href={`/admin/orders/${e.order.id}`} className="inline-flex min-h-11 items-center underline underline-offset-4">Open the order</Link>
              {e.order.shipPhone && (
                <a href={`https://wa.me/${e.order.shipPhone.replace(/\D/g, "")}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline underline-offset-4">
                  WhatsApp {formatPkMobile(e.order.shipPhone)}
                </a>
              )}
              {e.replacementOrder && (
                <Link href={`/admin/orders/${e.replacementOrder.id}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
                  Replacement {orderCode(e.replacementOrder.number)} ({statusLabels[e.replacementOrder.status]})
                </Link>
              )}
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  const id = `card-${title.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <section aria-labelledby={id} className="border border-line bg-paper p-5 sm:p-6">
      <h2 id={id} className="font-display text-2xl">{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-stone">{label}</dt>
      <dd className={`text-right tabular-nums ${strong ? "font-medium text-ink" : ""}`}>{value}</dd>
    </div>
  );
}

function Quote({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mt-4 border-l-2 border-gold pl-4 text-sm">
      <span className="block text-xs text-stone">{label}</span>
      <span className="mt-0.5 block whitespace-pre-line">{children}</span>
    </div>
  );
}
