import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Upload } from "lucide-react";
import { buttonClass } from "@/components/admin/button-class";
import { ProductList } from "@/components/admin/product-list";
import { getHandPickedCollections, listProducts } from "@/lib/admin/products";
import { LOW_STOCK } from "@/lib/catalog-types";
import { can } from "@/lib/staff/roles";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Products" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function ProductsPage({ searchParams }: PageProps<"/admin/products">) {
  const staff = await requireStaff("catalog.view");
  const canPublish = can(staff.role, "catalog.publish");
  const canCollect = can(staff.role, "catalog.collections");
  const sp = await searchParams;
  const filter = { q: one(sp.q), line: one(sp.line), status: one(sp.status), stock: one(sp.stock), page: Number(one(sp.page)) || 1 };
  const [{ rows, total, page, pages }, collections] = await Promise.all([listProducts(filter), canCollect ? getHandPickedCollections() : []]);
  const pageHref = (n: number) => `/admin/products?${new URLSearchParams({ ...Object.fromEntries(Object.entries(filter).filter(([k, v]) => v && k !== "page")), page: String(n) })}`;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-3xl">Products</h1>
        <div className="flex flex-wrap gap-3">
          <Link href="/admin/products/import" className={buttonClass("outline")}>
            <Upload className="h-4 w-4" aria-hidden strokeWidth={1.5} /> Import from a spreadsheet
          </Link>
          <Link href="/admin/products/new" className={buttonClass("solid")}>
            <Plus className="h-4 w-4" aria-hidden strokeWidth={1.5} /> Add a piece
          </Link>
        </div>
      </div>

      <form role="search" aria-label="Find pieces" className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_auto_auto_auto_auto]">
        <label className="sr-only" htmlFor="q">Name or SKU</label>
        <input id="q" name="q" type="search" defaultValue={filter.q} placeholder="Name or SKU" className="min-h-11 border border-line bg-paper px-3 text-base focus:border-ink focus:outline-none" />
        <Select name="line" label="Line" value={filter.line} options={[["", "Both lines"], ["SILVER", "Silver"], ["FASHION", "Fashion"]]} />
        <Select name="status" label="Status" value={filter.status} options={[["", "Not archived"], ["LIVE", "Live"], ["DRAFT", "Draft"], ["ARCHIVED", "Archived"]]} />
        <Select name="stock" label="Stock" value={filter.stock} options={[["", "Any stock"], ["low", `${LOW_STOCK} or fewer`], ["out", "Sold out"]]} />
        <button type="submit" className={buttonClass("outline")}>Filter</button>
      </form>

      <p className="mt-6 text-sm text-stone" role="status">
        {total === 0 ? "No pieces match." : `${total} ${total === 1 ? "piece" : "pieces"}`}
      </p>

      {/* Rendered with no rows too: a bulk action that empties the list (archiving the last piece) still shows its result. */}
      <ProductList
        key={`${filter.q}|${filter.line}|${filter.status}|${filter.stock}|${page}`}
        rows={rows.map((p) => ({
          id: p.id,
          name: p.name,
          meta: `${p.line === "SILVER" ? "Silver" : "Fashion"} · ${p.category.name}`,
          status: p.status,
          updatedAt: p.updatedAt.toISOString(),
          fixedPrice: p.pricingMode === "FIXED",
          photo: p.media[0] ?? null,
          variants: p.variants.map((v) => ({
            id: v.id,
            label: [v.size, v.colour].filter(Boolean).join(" · ") || v.sku,
            priceMinor: v.priceMinor,
            compareAtMinor: v.compareAtMinor,
            stock: v.stock,
          })),
        }))}
        canPublish={canPublish}
        canCollect={canCollect}
        collections={collections}
      />

      {pages > 1 && (
        <nav aria-label="Pages" className="mt-6 flex items-center justify-between text-sm">
          {page > 1 ? <Link href={pageHref(page - 1)} className="min-h-11 py-3 underline underline-offset-4">Previous</Link> : <span />}
          <span className="text-stone">Page {page} of {pages}</span>
          {page < pages ? <Link href={pageHref(page + 1)} className="min-h-11 py-3 underline underline-offset-4">Next</Link> : <span />}
        </nav>
      )}
    </>
  );
}

function Select({ name, label, value, options }: { name: string; label: string; value: string; options: [string, string][] }) {
  return (
    <>
      <label className="sr-only" htmlFor={`f-${name}`}>{label}</label>
      <select id={`f-${name}`} name={name} defaultValue={value} className="min-h-11 border border-line bg-paper px-3 text-base focus:border-ink focus:outline-none">
        {options.map(([v, l]) => (
          <option key={v} value={v}>{l}</option>
        ))}
      </select>
    </>
  );
}
