import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { LOW_STOCK } from "@/lib/catalog-types";
import { soldOutBestsellers, stuckWithCourier } from "@/lib/admin/attention";
import { ORDER_RULES } from "@/lib/admin/order-flow";
import { ADVANCE_PROVIDER } from "@/lib/orders";
import { can } from "@/lib/staff/roles";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Dashboard" };

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);

export default async function AdminHome() {
  const staff = await requireStaff();
  const catalog = can(staff.role, "catalog.view");
  const manage = can(staff.role, "orders.manage");
  const pack = can(staff.role, "orders.pack");
  const reviews = can(staff.role, "reviews.manage");

  // One grouped count for the queues, plus the two time-based ones. The local database serves one connection at a time.
  const [byStatus, overdue, late, stuck, exchanges, reviewsWaiting, advancesToRefund] = await Promise.all([
    pack ? db.order.groupBy({ by: ["status"], where: { status: { in: ["NEW", "CONFIRMED", "PACKED", "DELIVERED"] } }, _count: { _all: true } }) : [],
    manage ? db.order.count({ where: { status: "NEW", createdAt: { lt: hoursAgo(ORDER_RULES.confirmOverdueHours) } } }) : 0,
    manage ? db.order.count({ where: { status: { in: ["CONFIRMED", "PACKED"] }, createdAt: { lt: hoursAgo(ORDER_RULES.notShippedHours) } } }) : 0,
    manage ? stuckWithCourier() : 0,
    manage ? db.exchange.groupBy({ by: ["status"], where: { status: { in: ["REQUESTED", "RECEIVED"] } }, _count: { _all: true } }) : [],
    reviews ? db.review.count({ where: { status: "PENDING" } }) : 0,
    // Advances received on orders that were then cancelled: the customer is owed their money back.
    manage ? db.payment.count({ where: { provider: ADVANCE_PROVIDER, status: "PAID", order: { status: "CANCELLED" } } }) : 0,
  ]);
  const exchangeCount = (status: string) => exchanges.find((g) => g.status === status)?._count._all ?? 0;
  const count = (status: string) => byStatus.find((g) => g.status === status)?._count._all ?? 0;
  const [toConfirm, toPack, toBook, cashDue] = [count("NEW"), count("CONFIRMED"), count("PACKED"), count("DELIVERED")];
  const [live, drafts, low, bestsellersOut] = catalog
    ? await Promise.all([
        db.product.count({ where: { status: "LIVE" } }),
        db.product.count({ where: { status: "DRAFT" } }),
        db.variant.count({ where: { product: { status: "LIVE" }, stock: { lte: LOW_STOCK } } }),
        soldOutBestsellers(),
      ])
    : [0, 0, 0, 0];

  return (
    <>
      <h1 className="font-display text-3xl">Hello, {staff.name.split(" ")[0]}</h1>

      {pack && (
        <section aria-labelledby="orders-heading" className="mt-8">
          <h2 id="orders-heading" className="label text-stone">Orders needing attention</h2>
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
            {manage && <Stat label="To confirm" value={toConfirm} href="/admin/orders?queue=confirm" />}
            {manage && <Stat label={`Not confirmed after ${ORDER_RULES.confirmOverdueHours} h`} value={overdue} href="/admin/orders?queue=confirm" alert />}
            <Stat label="To pack" value={toPack} href="/admin/orders?queue=pack" />
            <Stat label="To book with the courier" value={toBook} href="/admin/orders?queue=book" />
            {manage && <Stat label={`Not shipped after ${ORDER_RULES.notShippedHours} h`} value={late} href="/admin/orders?queue=pack" alert />}
            {manage && <Stat label={`With the courier over ${ORDER_RULES.stuckWithCourierDays} days`} value={stuck} href="/admin/orders?queue=transit" alert />}
            {manage && <Stat label="Delivered, cash not yet received" value={cashDue} href="/admin/orders?queue=cash" />}
            {manage && <Stat label="Exchange requests to decide" value={exchangeCount("REQUESTED")} href="/admin/exchanges?queue=requested" alert />}
            {manage && <Stat label="Returned pieces to settle" value={exchangeCount("RECEIVED")} href="/admin/exchanges?queue=received" />}
            {reviews && <Stat label="Reviews waiting" value={reviewsWaiting} href="/admin/reviews" />}
            {manage && advancesToRefund > 0 && <Stat label="Advances to refund" value={advancesToRefund} href="/admin/orders?queue=closed" alert />}
          </ul>
        </section>
      )}

      {catalog && (
        <section aria-labelledby="catalog-heading" className="mt-10">
          <h2 id="catalog-heading" className="label text-stone">Catalog</h2>
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <Stat label="Live pieces" value={live} href="/admin/products?status=LIVE" />
            <Stat label="Drafts" value={drafts} href="/admin/products?status=DRAFT" />
            <Stat label={`Sizes with ${LOW_STOCK} or fewer left`} value={low} href="/admin/products?stock=low" />
            <Stat label="Bestsellers sold out" value={bestsellersOut} href="/admin/products?status=LIVE&stock=out" alert />
          </ul>
        </section>
      )}
    </>
  );
}

function Stat({ label, value, href, alert }: { label: string; value: number; href: string; alert?: boolean }) {
  const flagged = alert && value > 0;
  return (
    <li>
      <Link href={href} className={`block h-full border bg-paper p-4 hover:border-ink sm:p-5 ${flagged ? "border-alert" : "border-line"}`}>
        <span className={`block text-sm ${flagged ? "text-alert" : "text-stone"}`}>{label}</span>
        <span className="mt-2 block font-display text-3xl tabular-nums sm:text-4xl">{value}</span>
      </Link>
    </li>
  );
}
