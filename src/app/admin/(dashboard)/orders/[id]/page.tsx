import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Gift, Printer } from "lucide-react";
import { StartExchangeForm } from "@/components/admin/exchange-desk";
import { Notice } from "@/components/admin/form";
import { AdvanceActions, CodToggle, OrderActions, OrderNoteForm, RefundAdvance, ResendWhatsApp } from "@/components/admin/order-actions";
import { OrderStatusBadge } from "@/components/admin/order-status";
import { actionsFor, ageLabel, courierLabel, hoursSince, ORDER_RULES, queueOf, statusLabels } from "@/lib/admin/order-flow";
import { orderMessages, templateValues } from "@/lib/admin/order-messages";
import { advanceToRefund, getOrderForStaff } from "@/lib/admin/orders";
import { whatsappLink } from "@/lib/contact";
import { ADVANCE_PROVIDER, orderToken } from "@/lib/orders";
import { levelFor, riskLabels } from "@/lib/risk";
import { getTemplates } from "@/lib/settings";
import { TEMPLATE_LABELS } from "@/lib/store-settings";
import { db } from "@/lib/db";
import { EXCHANGE_RULES, exchangeStatusLabels, openStatuses, requestable } from "@/lib/exchanges/rules";
import { formatPKR } from "@/lib/money";
import { formatPkMobile, orderCode } from "@/lib/pakistan";
import { siteUrl } from "@/lib/seo";
import { can } from "@/lib/staff/roles";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Order" };

const when = new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" });

export default async function OrderPage({ params }: PageProps<"/admin/orders/[id]">) {
  const staff = await requireStaff("orders.view");
  const { id } = await params;
  const order = await getOrderForStaff(staff, id);
  if (!order) notFound();

  const now = new Date();
  const manage = can(staff.role, "orders.manage");
  const exchanges = manage
    ? await db.exchange.findMany({ where: { orderId: order.id }, orderBy: { createdAt: "desc" }, select: { id: true, status: true, isRefund: true, createdAt: true, items: { select: { orderItemId: true, quantity: true } } } })
    : [];
  const left = requestable(order.items, exchanges.filter((e) => e.status !== "REJECTED").flatMap((e) => e.items));
  const canStartExchange = manage && (order.status === "DELIVERED" || order.status === "CASH_RECEIVED") && !exchanges.some((e) => openStatuses.includes(e.status)) && [...left.values()].some((n) => n > 0);
  const actions = actionsFor(order.status, staff.role);
  const overdue = order.status === "NEW" && hoursSince(order.createdAt, now) >= ORDER_RULES.confirmOverdueHours;
  const shipment = order.shipments[0];
  const cod = order.totalMinor - order.advanceMinor;
  const risk = levelFor(order.riskScore);
  const advance = order.payments.find((p) => p.provider === ADVANCE_PROVIDER);
  // One-tap WhatsApp messages, only for staff who may see the customer's number.
  const messages = order.shipPhone && can(staff.role, "orders.contact")
    ? orderMessages(
        await getTemplates(),
        order.status,
        templateValues(order, {
          courier: shipment ? courierLabel(shipment.courier) : null,
          tracking: shipment?.trackingNumber,
          orderLink: `${siteUrl()}/order/${orderToken(order.id)}`,
          exchangeDays: EXCHANGE_RULES.windowDays,
        }),
      )
    : null;
  const timeline = [
    ...order.history.map((h) => ({ at: h.createdAt, key: h.id, title: statusLabels[h.to], by: h.actorName, body: h.note })),
    ...order.notes.map((n) => ({ at: n.createdAt, key: n.id, title: "Note", by: n.staff.name, body: n.body })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());

  return (
    <>
      <Link href={`/admin/orders?queue=${queueOf(order.status)}`} className="inline-flex min-h-11 items-center gap-2 text-sm text-stone hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden strokeWidth={1.5} /> Orders
      </Link>

      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-3xl tabular-nums">Order {orderCode(order.number)}</h1>
        <OrderStatusBadge status={order.status} />
        {overdue && <span className="label border border-alert px-2 py-1 text-[10px] text-alert">Call overdue</span>}
        {risk !== "low" && (
          <span className={`label border px-2 py-1 text-[10px] ${risk === "high" ? "border-alert text-alert" : "border-ink text-ink"}`}>{riskLabels[risk]}</span>
        )}
        {advance?.status === "PENDING" && <span className="label border border-ink px-2 py-1 text-[10px] text-ink">Advance due</span>}
        {order.giftWrap && (
          <span className="label inline-flex items-center gap-1 border border-line px-2 py-1 text-[10px] text-stone">
            <Gift className="h-3 w-3" aria-hidden strokeWidth={1.5} /> Gift
          </span>
        )}
      </div>
      <p className="mt-1 text-sm text-stone">
        Placed {when.format(order.createdAt)} ({ageLabel(order.createdAt, now)}) · Cash on delivery
      </p>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_22rem] lg:items-start">
        <div className="space-y-6 lg:sticky lg:top-24 lg:col-start-2 lg:row-start-1">
          <Card title="Next step">
            <OrderActions orderId={order.id} actions={actions} canCall={manage && order.status === "NEW"} callAttempts={order.callAttempts} pending={advanceToRefund(order, advance) ? `Refund the ${formatPKR(advance!.amountMinor)} advance (below).` : undefined} />
            {order.status !== "NEW" && order.status !== "CANCELLED" && (
              <Link href={`/admin/print/slips?ids=${order.id}`} target="_blank" className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm underline underline-offset-4">
                <Printer className="h-4 w-4" aria-hidden strokeWidth={1.5} /> Print packing slip
              </Link>
            )}
            {order.closedReason && <p className="mt-3 text-sm text-stone">Reason: {order.closedReason}{order.refused ? " (refused)" : ""}</p>}
          </Card>

          {manage && advance && (
            <Card title="Advance">
              <p className="text-sm text-ink">
                {formatPKR(advance.amountMinor)} by bank transfer or wallet, before the order is confirmed.{" "}
                {advance.status === "REFUNDED"
                  ? `Refunded (${advance.reference}).`
                  : advance.status === "PAID"
                    ? `Received${advance.reference ? ` (reference ${advance.reference})` : ""}.`
                    : "Not received yet."}
              </p>
              {advanceToRefund(order, advance) && (
                <div className="mt-4 space-y-4">
                  <Notice tone="error">The order was cancelled after the customer paid this advance. Send {formatPKR(advance.amountMinor)} back, then record it here.</Notice>
                  <RefundAdvance orderId={order.id} amount={formatPKR(advance.amountMinor)} />
                </div>
              )}
              {advance.status === "PENDING" && order.status === "NEW" && (
                <div className="mt-4">
                  <AdvanceActions orderId={order.id} amount={formatPKR(advance.amountMinor)} />
                </div>
              )}
            </Card>
          )}

          {manage && (
            <Card title="Risk">
              <p className="text-sm">
                <span className={risk === "high" ? "text-alert" : "text-ink"}>{riskLabels[risk]}</span>
                <span className="text-stone"> · score {order.riskScore} of 100</span>
              </p>
              {order.riskReasons.length > 0 && (
                <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-stone">
                  {order.riskReasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-xs text-stone">Worked out when the order was placed. High-risk orders are flagged, never blocked: call before confirming.</p>
            </Card>
          )}

          {manage && order.whatsapp.length > 0 && (
            <Card title="WhatsApp">
              {/* Announced when a status changes, e.g. after Send again (its button goes once the message is sent). */}
              <ul className="space-y-4 text-sm" aria-live="polite">
                {order.whatsapp.map((m) => (
                  <li key={m.id}>
                    <span className="block text-ink">
                      {waKindLabels[m.kind]} · <span className={m.status === "FAILED" ? "text-alert" : ""}>{waStatusLabels[m.status]}</span>
                    </span>
                    {m.sentAt && <span className="block text-xs text-stone">Sent {when.format(m.sentAt)}</span>}
                    {m.reply && m.repliedAt && (
                      <span className="block text-ink">
                        Customer tapped &ldquo;{m.reply}&rdquo; · {when.format(m.repliedAt)}
                      </span>
                    )}
                    {m.reply && /confirm/i.test(m.reply) && order.status === "NEW" && order.advanceMinor > 0 && (
                      <span className="block text-xs text-stone">The advance is still due, so the order waits for it.</span>
                    )}
                    {m.error && (m.status === "FAILED" || m.status === "SKIPPED") && <span className="block text-xs text-stone">{m.error}</span>}
                    {(m.status === "FAILED" || m.status === "SKIPPED") && (m.kind === "CONFIRM" ? order.status === "NEW" : order.status === "BOOKED" || order.status === "IN_TRANSIT") && (
                      <ResendWhatsApp orderId={order.id} kind={m.kind} label={waKindLabels[m.kind]} />
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {shipment && (
            <Card title="Courier">
              <dl className="space-y-1 text-sm">
                <Row label="Courier" value={courierLabel(shipment.courier)} />
                <Row label="Tracking" value={shipment.trackingNumber ?? "—"} />
                {shipment.bookedAt && <Row label="Booked" value={when.format(shipment.bookedAt)} />}
                {shipment.deliveredAt && <Row label="Delivered" value={when.format(shipment.deliveredAt)} />}
                {shipment.returnedAt && <Row label="Returned" value={when.format(shipment.returnedAt)} />}
                {shipment.remittedAt && <Row label="Cash received" value={when.format(shipment.remittedAt)} />}
              </dl>
            </Card>
          )}

          {manage && (exchanges.length > 0 || canStartExchange) && (
            <Card title="Exchanges">
              {exchanges.length > 0 && (
                <ul className="space-y-2 text-sm">
                  {exchanges.map((e) => (
                    <li key={e.id}>
                      <Link href={`/admin/exchanges/${e.id}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
                        {e.isRefund ? "Refund" : "Exchange"} · {exchangeStatusLabels[e.status]} · {when.format(e.createdAt)}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {canStartExchange && (
                <div className="mt-2">
                  <StartExchangeForm orderId={order.id} items={order.items.map((i) => ({ id: i.id, label: `${i.name}${i.variantLabel ? `, ${i.variantLabel}` : ""}`, available: left.get(i.id) ?? 0 }))} />
                </div>
              )}
            </Card>
          )}

          {manage && (
            <Card title="Customer">
              <dl className="space-y-1 text-sm">
                <Row label="Earlier orders" value={String(order.pastOrders.total)} />
                <Row label="Delivered" value={String(order.pastOrders.delivered)} />
                <Row label="Returned" value={String(order.pastOrders.returned)} />
                <Row label="Cancelled" value={String(order.pastOrders.cancelled)} />
                <Row label="Refused parcels" value={String(order.customer.refusalCount)} />
              </dl>
              {order.customer.codBlocked && <p className="mt-3 text-sm text-alert">Cash on delivery is switched off for this number.</p>}
              <div className="mt-4">
                <CodToggle customerId={order.customer.id} blocked={order.customer.codBlocked} />
              </div>
              {can(staff.role, "customers.view") && !order.customer.erasedAt && (
                <Link href={`/admin/customers/${order.customer.id}`} className="mt-2 inline-flex min-h-11 items-center text-sm underline underline-offset-4">
                  Customer page
                </Link>
              )}
              {order.customer.erasedAt && <p className="mt-3 text-sm text-stone">This customer&rsquo;s details were erased at their request.</p>}
            </Card>
          )}
        </div>
        <div className="space-y-6 lg:col-start-1 lg:row-start-1">
          <Card title="Pieces">
            <ul className="divide-y divide-line">
              {order.items.map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-4 py-3 text-sm">
                  <span className="min-w-0">
                    <span className="block">
                      {item.variant?.product ? (
                        <Link href={`/admin/products/${item.variant.product.id}`} className="underline-offset-4 hover:underline">{item.name}</Link>
                      ) : (
                        item.name
                      )}
                    </span>
                    <span className="block text-xs text-stone">
                      {[item.variantLabel, item.sku].filter(Boolean).join(" · ")} · {item.quantity} × {formatPKR(item.unitPriceMinor)}
                    </span>
                  </span>
                  <span className="tabular-nums">{formatPKR(item.lineTotalMinor)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
              <Row label="Subtotal" value={formatPKR(order.subtotalMinor)} />
              {order.discountMinor > 0 && <Row label={discountLabel(order)} value={`− ${formatPKR(order.discountMinor)}`} />}
              <Row
                label={order.discountName && order.discountMinor === 0 ? `Delivery (${discountLabel(order)})` : "Delivery"}
                value={order.shippingMinor ? formatPKR(order.shippingMinor) : "Free"}
              />
              <Row label="Total" value={formatPKR(order.totalMinor)} strong />
              {order.advanceMinor > 0 && <Row label={advance?.status === "REFUNDED" ? "Advance, refunded" : advance?.status === "PAID" ? "Advance, received" : "Advance, not received yet"} value={`− ${formatPKR(order.advanceMinor)}`} />}
              <Row label="Cash to collect" value={formatPKR(cod)} strong />
            </dl>
          </Card>

          <Card title="Deliver to">
            <address className="text-sm not-italic leading-relaxed">
              {order.shipName}
              <br />
              {order.shipLine1}
              {order.shipLine2 && (
                <>
                  <br />
                  {order.shipLine2}
                </>
              )}
              <br />
              {[order.shipArea, order.shipCity, order.shipProvince].filter(Boolean).join(", ")}
            </address>
            {order.shipPhone && (
              <p className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
                <a href={`tel:${order.shipPhone}`} className="inline-flex min-h-11 items-center underline underline-offset-4">{formatPkMobile(order.shipPhone)}</a>
                <a href={whatsappLink(order.shipPhone)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center underline underline-offset-4">
                  WhatsApp<span className="sr-only"> (opens WhatsApp)</span>
                </a>
              </p>
            )}
            {order.shipPhone && messages && (
              <details className="mt-4 border-t border-line pt-3">
                <summary className="flex min-h-11 cursor-pointer items-center text-sm text-ink">Message on WhatsApp</summary>
                <p className="mt-1 text-xs text-stone">
                  Opens WhatsApp with the words filled in. Read them before you press send.{" "}
                  {can(staff.role, "settings.messages") && <Link href="/admin/settings/messages" className="underline underline-offset-4">Change the words</Link>}
                </p>
                <ul className="mt-3 space-y-3">
                  {messages.map((m) => (
                    <li key={m.key} className="border border-line p-3">
                      <a href={whatsappLink(order.shipPhone!, m.text)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm text-ink underline underline-offset-4">
                        {TEMPLATE_LABELS[m.key].title}<span className="sr-only"> (opens WhatsApp)</span>
                      </a>
                      {m.suggested && <span className="label ml-2 border border-ink px-1.5 py-0.5 text-[10px] text-ink">Now</span>}
                      <p className="mt-1 line-clamp-3 whitespace-pre-line text-xs text-stone">{m.text}</p>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {order.customerNote && <Quote label="Customer's note">{order.customerNote}</Quote>}
            {order.giftWrap && <Quote label="Gift message">{order.giftNote || "Gift wrap, no message."}</Quote>}
          </Card>

          <Card title="History">
            <ol className="space-y-4">
              {timeline.map((t) => (
                <li key={t.key} className="border-l-2 border-line pl-4 text-sm">
                  <span className="block">
                    {t.title} <span className="text-stone">· {t.by} · {when.format(t.at)}</span>
                  </span>
                  {t.body && <span className="mt-0.5 block whitespace-pre-line text-stone">{t.body}</span>}
                </li>
              ))}
            </ol>
            <div className="mt-6 border-t border-line pt-4">
              <OrderNoteForm orderId={order.id} />
            </div>
          </Card>
        </div>

      </div>
    </>
  );
}

const waKindLabels = { CONFIRM: "Order confirmation", SHIPPED: "On its way, with tracking" } as const;
const waStatusLabels = { QUEUED: "Waiting to send", SENT: "Sent", DELIVERED: "Delivered", READ: "Read", FAILED: "Not delivered", SKIPPED: "Not sent" } as const;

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
      <dd className={`tabular-nums ${strong ? "font-medium text-ink" : ""}`}>{value}</dd>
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

/** "Eid sale, code EID25": the discount as it was when the order was placed. */
function discountLabel(order: { discountName: string | null; discountCode: string | null }) {
  return [order.discountName ?? "Discount", order.discountCode && `code ${order.discountCode}`].filter(Boolean).join(", ");
}
