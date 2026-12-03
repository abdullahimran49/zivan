import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { LOW_STOCK } from "@/lib/catalog-types";
import { can } from "@/lib/staff/roles";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Dashboard" };

export default async function AdminHome() {
  const staff = await requireStaff();
  const catalog = can(staff.role, "catalog.view");
  const [live, drafts, low] = catalog
    ? await Promise.all([
        db.product.count({ where: { status: "LIVE" } }),
        db.product.count({ where: { status: "DRAFT" } }),
        db.variant.count({ where: { product: { status: "LIVE" }, stock: { lte: LOW_STOCK } } }),
      ])
    : [0, 0, 0];

  return (
    <>
      <h1 className="font-display text-3xl">Hello, {staff.name.split(" ")[0]}</h1>
      {catalog ? (
        <ul aria-label="Catalog at a glance" className="mt-8 grid gap-4 sm:grid-cols-3">
          <Stat label="Live pieces" value={live} href="/admin/products?status=LIVE" />
          <Stat label="Drafts" value={drafts} href="/admin/products?status=DRAFT" />
          <Stat label={`Sizes with ${LOW_STOCK} or fewer left`} value={low} href="/admin/products?stock=low" />
        </ul>
      ) : (
        <p className="mt-4 text-sm text-stone">Orders arrive here once the orders dashboard is ready.</p>
      )}
    </>
  );
}

function Stat({ label, value, href }: { label: string; value: number; href: string }) {
  return (
    <li>
      <Link href={href} className="block border border-line bg-paper p-5 hover:border-ink">
        <span className="block text-sm text-stone">{label}</span>
        <span className="mt-2 block font-display text-4xl">{value}</span>
      </Link>
    </li>
  );
}
