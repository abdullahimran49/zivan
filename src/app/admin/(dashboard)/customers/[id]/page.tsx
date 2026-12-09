import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowLeft, Download } from "lucide-react";
import { buttonClass } from "@/components/admin/button-class";
import { EraseForm, TagsForm } from "@/components/admin/customer-forms";
import { CustomerTags } from "@/components/admin/customer-tags";
import { CodToggle } from "@/components/admin/order-actions";
import { OrderStatusBadge } from "@/components/admin/order-status";
import { getCustomer } from "@/lib/admin/customers";
import { whatsappLink } from "@/lib/contact";
import { autoTags, successText } from "@/lib/customers";
import { formatPKR } from "@/lib/money";
import { formatPkMobile, orderCode } from "@/lib/pakistan";
import { can } from "@/lib/staff/roles";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Customer" };

const day = new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeZone: "Asia/Karachi" });
const ID = /^[a-z0-9]{10,40}$/;

export default async function CustomerPage({ params }: PageProps<"/admin/customers/[id]">) {
  const staff = await requireStaff("customers.view");
  const { id } = await params;
  if (!ID.test(id)) notFound();
  const c = await getCustomer(id);
  if (!c) notFound();

  if (c.erasedAt) {
    return (
      <>
        <Back />
        <h1 className="mt-4 font-display text-3xl">Erased customer</h1>
        <p className="mt-3 max-w-2xl text-sm text-stone">
          Personal details were erased at the customer&rsquo;s request on {day.format(c.erasedAt)}. Their {c.orders} {c.orders === 1 ? "order keeps" : "orders keep"} amounts and city only.
        </p>
      </>
    );
  }

  const shopTags = autoTags(c);
  const privacy = can(staff.role, "customers.privacy");

  return (
    <>
      <Back />
      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl">{c.name ?? "No name given"}</h1>
          <p className="mt-1 text-sm text-stone">Customer since {day.format(c.createdAt)}</p>
        </div>
        <CustomerTags tags={[...shopTags, ...c.tags]} />
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-px border border-line bg-line md:grid-cols-4">
        <Figure label="Spent" value={formatPKR(c.spentMinor)} note="Delivered orders, less refunds" />
        <Figure label="Orders" value={String(c.orders)} note={`${c.delivered} delivered · ${c.open} on the way`} />
        <Figure label="Delivered" value={successText(c)} note={`${c.refused} refused · ${c.cancelled} cancelled`} />
        <Figure label="Average order" value={c.delivered ? formatPKR(Math.round(c.spentMinor / c.delivered)) : "–"} note="Per delivered order" />
      </dl>

      <div className="mt-8 grid gap-6 lg:grid-cols-[2fr_1fr]">
        <section aria-labelledby="orders" className="min-w-0">
          <h2 id="orders" className="font-display text-2xl">Orders</h2>
          {c.orderList.length === 0 ? (
            <p className="mt-3 text-sm text-stone">No orders.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line border-y border-line bg-paper">
              {c.orderList.map((o) => {
                const pieces = o.items.reduce((n, i) => n + i.quantity, 0);
                const refunded = o.exchanges.reduce((n, e) => n + (e.refundedAt ? (e.refundMinor ?? 0) : 0), 0);
                return (
                  <li key={o.id}>
                    <Link href={`/admin/orders/${o.id}`} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-ivory sm:grid-cols-[7rem_1fr_auto_7rem]">
                      <span className="font-medium tabular-nums">{orderCode(o.number)}</span>
                      <span className="text-right text-sm tabular-nums sm:order-last">{formatPKR(o.totalMinor)}</span>
                      <span className="text-xs text-stone sm:text-sm">
                        {day.format(o.createdAt)} · {pieces} {pieces === 1 ? "piece" : "pieces"} · {o.shipCity}
                        {o.discountCode ? ` · ${o.discountCode}` : ""}
                        {refunded > 0 ? ` · ${formatPKR(refunded)} refunded` : ""}
                        {o.exchanges.length > 0 && refunded === 0 ? " · exchange" : ""}
                      </span>
                      <span className="justify-self-end sm:justify-self-start"><OrderStatusBadge status={o.status} /></span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div className="space-y-6">
          <Card title="Contact">
            <p className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
              <a href={`tel:${c.phone}`} className="inline-flex min-h-11 items-center underline underline-offset-4 tabular-nums">{formatPkMobile(c.phone)}</a>
              <a href={whatsappLink(c.phone)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center underline underline-offset-4">
                WhatsApp<span className="sr-only"> (opens WhatsApp)</span>
              </a>
            </p>
            {c.email && <p className="mt-1 break-all text-sm">{c.email}</p>}
            {c.addresses.length > 0 && (
              <ul className="mt-4 space-y-3 border-t border-line pt-4">
                {c.addresses.map((a) => (
                  <li key={a.id}>
                    <address className="text-sm not-italic leading-relaxed">
                      {a.name}
                      <br />
                      {[a.line1, a.line2].filter(Boolean).join(", ")}
                      <br />
                      {[a.area, a.city, a.province].filter(Boolean).join(", ")}
                    </address>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Cash on delivery">
            <p className="text-sm text-stone">
              {c.codBlocked ? "Switched off for this number: they cannot place cash-on-delivery orders." : `Allowed. Refused parcels since it was last switched on: ${c.refusalCount}.`}
            </p>
            {can(staff.role, "orders.manage") && (
              <div className="mt-4">
                <CodToggle customerId={c.id} blocked={c.codBlocked} />
              </div>
            )}
          </Card>

          <Card title="Tags">
            <TagsForm id={c.id} tags={c.tags} version={c.updatedAt.toISOString()} />
          </Card>

          {privacy && (
            <Card title="Data requests">
              <p className="text-sm text-stone">When a customer asks for a copy of what the shop holds about them, or asks to be forgotten.</p>
              <a href={`/admin/customers/${c.id}/data`} download className={buttonClass("outline", "mt-4")}>
                <Download className="h-4 w-4" aria-hidden strokeWidth={1.5} /> Download their data
              </a>
              <div className="mt-6">
                <EraseForm id={c.id} />
              </div>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

function Back() {
  return (
    <Link href="/admin/customers" className="inline-flex min-h-11 items-center gap-2 text-sm text-stone hover:text-ink">
      <ArrowLeft className="h-4 w-4" aria-hidden strokeWidth={1.5} /> Customers
    </Link>
  );
}

function Figure({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="bg-paper px-4 py-4">
      <dt className="label text-[0.65rem] text-stone">{label}</dt>
      <dd className="mt-1 text-lg tabular-nums text-ink">{value}</dd>
      <dd className="mt-0.5 text-xs text-stone">{note}</dd>
    </div>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border border-line bg-paper p-5">
      <h2 className="font-display text-xl">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}
