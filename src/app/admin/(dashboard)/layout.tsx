import Link from "next/link";
import { Suspense } from "react";
import { Wordmark } from "@/components/brand/logo";
import { AdminNav } from "@/components/admin/admin-nav";
import { can, roleLabels } from "@/lib/staff/roles";
import { requireStaff } from "@/lib/staff/session";

/** Dashboard frame. The header and each page check the session themselves, behind Suspense. */
export default function DashboardLayout({ children }: LayoutProps<"/admin">) {
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-paper focus:px-4 focus:py-2">
        Skip to content
      </a>
      <header className="sticky top-0 z-30 border-b border-line bg-paper">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-2 px-5 py-3 lg:px-8">
          <Link href="/admin" aria-label="Staff dashboard home" className="py-2">
            <Wordmark className="w-24" />
          </Link>
          <Suspense fallback={<div className="h-11 flex-1" />}>
            <StaffHeader />
          </Suspense>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-5 py-8 lg:px-8 lg:py-10">
        <Suspense fallback={<p className="text-sm text-stone">Loading…</p>}>{children}</Suspense>
      </main>
    </>
  );
}

async function StaffHeader() {
  const staff = await requireStaff();
  const links = [
    { href: "/admin/orders", label: "Orders", show: can(staff.role, "orders.view") },
    { href: "/admin/exchanges", label: "Exchanges", show: can(staff.role, "orders.manage") },
    { href: "/admin/payouts", label: "Payouts", show: can(staff.role, "orders.manage") },
    { href: "/admin/sales", label: "Sales", show: can(staff.role, "sales.view") },
    { href: "/admin/customers", label: "Customers", show: can(staff.role, "customers.view") },
    { href: "/admin/reviews", label: "Reviews", show: can(staff.role, "reviews.manage") },
    { href: "/admin/products", label: "Products", show: can(staff.role, "catalog.view") },
    { href: "/admin/collections", label: "Collections", show: can(staff.role, "catalog.collections") },
    { href: "/admin/discounts", label: "Discounts", show: can(staff.role, "discounts.manage") },
    { href: "/admin/homepage", label: "Home page", show: can(staff.role, "content.edit") },
    { href: "/admin/pages", label: "Pages", show: can(staff.role, "content.edit") },
    { href: "/admin/silver-rate", label: "Silver rate", show: can(staff.role, "silver.set") },
    { href: "/admin/staff", label: "Staff", show: can(staff.role, "staff.manage") },
    { href: "/admin/settings", label: "Settings", show: can(staff.role, "settings.view") },
  ].filter((l) => l.show);
  return (
    <>
      <AdminNav links={links.map(({ href, label }) => ({ href, label }))} />
      <Link href="/admin/security" className="ml-auto flex min-h-11 items-center gap-2 text-sm text-stone hover:text-ink">
        <span className="hidden sm:inline">{staff.name}</span>
        <span className="label text-ink">{roleLabels[staff.role]}</span>
      </Link>
    </>
  );
}
