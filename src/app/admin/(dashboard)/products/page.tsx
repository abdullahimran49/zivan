import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { buttonClass } from "@/components/admin/button-class";
import { PhotoThumb } from "@/components/admin/photo-thumb";
import { listProducts } from "@/lib/admin/products";
import { LOW_STOCK } from "@/lib/catalog-types";
import { formatPKR } from "@/lib/money";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Products" };

const statusLabel = { DRAFT: "Draft", LIVE: "Live", SCHEDULED: "Scheduled", ARCHIVED: "Archived" } as const;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function ProductsPage({ searchParams }: PageProps<"/admin/products">) {
  await requireStaff("catalog.view");
  const sp = await searchParams;
  const filter = { q: one(sp.q), line: one(sp.line), status: one(sp.status), stock: one(sp.stock), page: Number(one(sp.page)) || 1 };
  const { rows, total, page, pages } = await listProducts(filter);
  const pageHref = (n: number) => `/admin/products?${new URLSearchParams({ ...Object.fromEntries(Object.entries(filter).filter(([k, v]) => v && k !== "page")), page: String(n) })}`;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-3xl">Products</h1>
        <Link href="/admin/products/new" className={buttonClass("solid")}>
          <Plus className="h-4 w-4" aria-hidden strokeWidth={1.5} /> Add a piece
        </Link>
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

      {rows.length > 0 && (
        <ul className="mt-3 divide-y divide-line border-y border-line bg-paper">
          {rows.map((p) => {
            const stock = p.variants.reduce((n, v) => n + v.stock, 0);
            const low = p.variants.some((v) => v.stock <= LOW_STOCK);
            const prices = p.variants.map((v) => v.priceMinor);
            const from = prices.length ? Math.min(...prices) : 0;
            return (
              <li key={p.id}>
                <Link href={`/admin/products/${p.id}`} className="grid grid-cols-[56px_1fr_auto] items-center gap-4 px-4 py-3 hover:bg-ivory md:grid-cols-[56px_2fr_1fr_1fr_1fr_auto]">
                  <PhotoThumb photo={p.media[0]} />
                  <span className="min-w-0">
                    <span className="block truncate text-ink">{p.name}</span>
                    <span className="block text-xs text-stone">
                      {p.line === "SILVER" ? "Silver" : "Fashion"} · {p.category.name}
                      <span className="md:hidden"> · {formatPKR(from)}</span>
                    </span>
                  </span>
                  <span className="hidden text-sm md:block">{prices.length > 1 && new Set(prices).size > 1 ? `from ${formatPKR(from)}` : formatPKR(from)}</span>
                  <span className={`hidden text-sm md:block ${stock === 0 || low ? "text-alert" : ""}`}>
                    {stock === 0 ? "Sold out" : `${stock} in stock`}
                  </span>
                  <span className="hidden text-sm text-stone md:block">{p.variants.length} {p.variants.length === 1 ? "option" : "options"}</span>
                  <StatusBadge status={p.status} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}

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

function StatusBadge({ status }: { status: keyof typeof statusLabel }) {
  const style = status === "LIVE" ? "border-ink text-ink" : status === "ARCHIVED" ? "border-line text-stone" : "border-stone text-stone";
  return <span className={`label border px-2 py-1 text-[10px] ${style}`}>{statusLabel[status]}</span>;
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
