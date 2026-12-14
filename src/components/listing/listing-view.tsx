"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { ProductCard } from "@/components/product/product-card";
import { rupees } from "@/lib/money";
import type { CatalogProduct } from "@/lib/catalog-types";

const sorts = [
  { value: "featured", label: "Featured" },
  { value: "new", label: "Newest" },
  { value: "price-asc", label: "Price, low to high" },
  { value: "price-desc", label: "Price, high to low" },
] as const;
type Sort = (typeof sorts)[number]["value"];

const prices = [
  { value: "any", label: "Any price", max: Infinity },
  { value: "3000", label: "Under Rs 3,000", max: rupees(3000) },
  { value: "5000", label: "Under Rs 5,000", max: rupees(5000) },
  { value: "10000", label: "Under Rs 10,000", max: rupees(10000) },
] as const;
type Price = (typeof prices)[number]["value"];

const isPrice = (v: string | null): v is Price => prices.some((p) => p.value === v);

/**
 * Filters and sort for a listing. The price band is kept in the address (?price=5000), so the
 * menu's price links open pre-filtered and a filtered view can be shared. It is read after the page
 * loads (the listing itself is cached and the same for every visitor).
 */
export function ListingView({ products }: { products: CatalogProduct[] }) {
  const [sort, setSort] = useState<Sort>("featured");
  const [price, setPrice] = useState<Price>("any");
  const [inStock, setInStock] = useState(false);
  const [sheet, setSheet] = useState(false);

  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("price");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is only readable after hydration
    if (isPrice(fromUrl)) setPrice(fromUrl);
  }, []);

  const choosePrice = (value: Price) => {
    setPrice(value);
    const url = new URL(window.location.href);
    if (value === "any") url.searchParams.delete("price");
    else url.searchParams.set("price", value);
    window.history.replaceState(window.history.state, "", url);
  };

  const shown = useMemo(() => {
    const max = prices.find((p) => p.value === price)!.max;
    const list = products.filter((p) => p.priceMinor < max && (!inStock || p.stock > 0));
    if (sort === "new") return [...list].sort((a, b) => b.newness - a.newness);
    if (sort === "price-asc") return [...list].sort((a, b) => a.priceMinor - b.priceMinor);
    if (sort === "price-desc") return [...list].sort((a, b) => b.priceMinor - a.priceMinor);
    // Featured: in-stock pieces first, keeping the merchandised order.
    return [...list].sort((a, b) => Number(b.stock > 0) - Number(a.stock > 0));
  }, [products, sort, price, inStock]);

  const active = (price !== "any" ? 1 : 0) + (inStock ? 1 : 0);
  const reset = () => {
    choosePrice("any");
    setInStock(false);
  };
  const count = `${shown.length} ${shown.length === 1 ? "piece" : "pieces"}`;

  const filters = (
    <Filters price={price} setPrice={choosePrice} inStock={inStock} setInStock={setInStock} />
  );

  return (
    <div className="lg:grid lg:grid-cols-[220px_1fr] lg:gap-14">
      {/* Desktop sidebar */}
      <aside aria-label="Filters" className="hidden lg:block">
        <div className="sticky top-28 space-y-8">
          {filters}
          {active > 0 && (
            <button type="button" onClick={reset} className="label text-ink underline decoration-gold underline-offset-[6px]">
              Clear filters
            </button>
          )}
        </div>
      </aside>

      <div>
        {/* Toolbar */}
        <div className="mb-6 flex items-center justify-between gap-4 border-b border-line py-2 lg:pb-3 lg:pt-0">
          <p className="text-xs text-stone" aria-live="polite">{count}</p>
          <button
            type="button"
            onClick={() => setSheet(true)}
            className="label flex min-h-11 items-center gap-2 text-ink lg:hidden"
            aria-haspopup="dialog"
          >
            <SlidersHorizontal className="h-4 w-4" strokeWidth={1.25} aria-hidden />
            Filter and sort{active > 0 && ` (${active})`}
          </button>
          <label className="hidden items-center gap-3 text-xs text-stone lg:flex">
            Sort by
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as Sort)}
              className="min-h-11 cursor-pointer border border-line bg-paper px-3 text-sm text-ink focus:border-ink"
            >
              {sorts.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </label>
        </div>

        {shown.length > 0 ? (
          <ul className="grid grid-cols-2 gap-x-3 gap-y-10 md:grid-cols-3 md:gap-x-6 md:gap-y-14">
            {shown.map((p) => (
              <li key={p.slug}>
                <ProductCard product={p} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="bg-ivory px-6 py-16 text-center">
            <p className="font-display text-2xl text-ink">Nothing matches these filters</p>
            <p className="mt-2 text-sm text-stone">Try another price, or clear the filters to see every piece.</p>
            <button type="button" onClick={reset} className="label mt-6 min-h-12 bg-ink px-8 text-paper transition-colors hover:bg-ink-soft">
              Clear filters
            </button>
          </div>
        )}
      </div>

      {sheet && (
        <FilterSheet onClose={() => setSheet(false)} count={count} onReset={reset} canReset={active > 0}>
          <fieldset>
            <legend className="label mb-4 text-stone">Sort by</legend>
            <div className="space-y-1">
              {sorts.map((s) => (
                <Radio key={s.value} name="sort-mobile" checked={sort === s.value} onChange={() => setSort(s.value)} label={s.label} />
              ))}
            </div>
          </fieldset>
          {filters}
        </FilterSheet>
      )}
    </div>
  );
}

function Filters({
  price,
  setPrice,
  inStock,
  setInStock,
}: {
  price: Price;
  setPrice: (p: Price) => void;
  inStock: boolean;
  setInStock: (v: boolean) => void;
}) {
  const name = useId();
  return (
    <>
      <fieldset>
        <legend className="label mb-4 text-stone">Price</legend>
        <div className="space-y-1">
          {prices.map((p) => (
            <Radio key={p.value} name={`price-${name}`} checked={price === p.value} onChange={() => setPrice(p.value)} label={p.label} />
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="label mb-4 text-stone">Availability</legend>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink">
          <input type="checkbox" checked={inStock} onChange={(e) => setInStock(e.target.checked)} className="h-4 w-4 accent-ink" />
          In stock only
        </label>
      </fieldset>
    </>
  );
}

function Radio({ name, checked, onChange, label }: { name: string; checked: boolean; onChange: () => void; label: string }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink">
      <input type="radio" name={name} checked={checked} onChange={onChange} className="h-4 w-4 accent-ink" />
      {label}
    </label>
  );
}

function FilterSheet({
  children,
  onClose,
  count,
  onReset,
  canReset,
}: {
  children: React.ReactNode;
  onClose: () => void;
  count: string;
  onReset: () => void;
  canReset: boolean;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    opener.current = document.activeElement;
    closeButton.current?.focus();
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
      (opener.current as HTMLElement | null)?.focus();
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 lg:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Filter and sort"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
        if (e.key !== "Tab") return;
        const items = e.currentTarget.querySelectorAll<HTMLElement>("button, input");
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }}
    >
      <div className="absolute inset-0 bg-ink/30" onClick={onClose} />
      <div className="absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col bg-paper animate-fade-up">
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-4">
          <p className="label text-ink">Filter and sort</p>
          <button ref={closeButton} type="button" onClick={onClose} aria-label="Close filters" className="-mr-2 flex h-11 w-11 items-center justify-center">
            <X className="h-5 w-5" strokeWidth={1.25} aria-hidden />
          </button>
        </div>
        <div className="flex-1 space-y-8 overflow-y-auto px-5 py-6">{children}</div>
        <div className="grid shrink-0 grid-cols-2 gap-3 border-t border-line p-4">
          <button type="button" onClick={onReset} disabled={!canReset} className="label min-h-12 border border-ink text-ink disabled:border-line disabled:text-stone">
            Clear
          </button>
          <button type="button" onClick={onClose} className="label min-h-12 bg-ink text-paper">
            Show {count}
          </button>
        </div>
      </div>
    </div>
  );
}
