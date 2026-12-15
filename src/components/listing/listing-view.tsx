"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { ProductCard } from "@/components/product/product-card";
import type { CatalogProduct } from "@/lib/catalog-types";
import {
  activeCount,
  applyListing,
  cleared,
  DEFAULT_STATE,
  facetsFor,
  listingQuery,
  offersNickelFree,
  PAGE_SIZE,
  parseListingState,
  PRICES,
  SORTS,
  togglePick,
  type Facet,
  type FacetKey,
  type ListingState,
  type Price,
  type Sort,
} from "@/lib/listing-filters";

/** Where the shopper was on this listing, so Back from a piece returns to the same spot. */
const scrollKey = () => `zv-listing:${window.location.pathname}${window.location.search}`;

/**
 * Filters, sort and "Load more" for a listing (rules in src/lib/listing-filters.ts). The listing
 * itself is cached and the same for every visitor; the filters live in the address and are read
 * once the page is interactive, so the menu's price links, shared links and Back all work.
 */
export function ListingView({ products }: { products: CatalogProduct[] }) {
  const [state, setState] = useState<ListingState>(DEFAULT_STATE);
  const [ready, setReady] = useState(false);
  const [sheet, setSheet] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const focusFrom = useRef<number | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is only readable after hydration
    setState(parseListingState(window.location.search, products));
    setReady(true);
  }, [products]);

  // Back from a piece: once the same pieces are showing again, return to where the shopper was.
  useEffect(() => {
    if (!ready) return;
    const saved = Number(sessionStorage.getItem(scrollKey()));
    sessionStorage.removeItem(scrollKey());
    if (saved > 0) requestAnimationFrame(() => window.scrollTo(0, saved));
    const remember = () => sessionStorage.setItem(scrollKey(), String(window.scrollY));
    window.addEventListener("pagehide", remember);
    return () => window.removeEventListener("pagehide", remember);
  }, [ready]);

  const update = (next: ListingState) => {
    setState(next);
    const url = `${window.location.pathname}${listingQuery(next)}${window.location.hash}`;
    window.history.replaceState(window.history.state, "", url);
  };

  const shown = useMemo(() => applyListing(products, state), [products, state]);
  const facets = useMemo(() => facetsFor(products, state), [products, state]);
  const nickel = offersNickelFree(products, state);
  const visible = shown.slice(0, state.show);
  const active = activeCount(state);
  const count = `${shown.length} ${shown.length === 1 ? "piece" : "pieces"}`;
  const reset = () => update(cleared(state));

  // After "Load more", keyboard and screen-reader users land on the first new piece.
  useEffect(() => {
    if (focusFrom.current === null) return;
    const item = list.current?.children[focusFrom.current];
    focusFrom.current = null;
    item?.querySelector<HTMLElement>("a")?.focus();
  }, [state.show]);

  const loadMore = () => {
    focusFrom.current = visible.length;
    update({ ...state, show: state.show + PAGE_SIZE });
  };

  const filters = <Filters state={state} facets={facets} nickel={nickel} onChange={update} />;

  return (
    <div className="lg:grid lg:grid-cols-[220px_1fr] lg:gap-14">
      {/* Desktop sidebar */}
      <aside aria-label="Filters" className="hidden lg:block">
        <div className="sticky top-28 max-h-[calc(100dvh-8rem)] space-y-8 overflow-y-auto pb-8 pr-2 [scrollbar-width:thin]">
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
        <div className="mb-4 flex items-center justify-between gap-4 border-b border-line py-2 lg:pb-3 lg:pt-0">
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
              value={state.sort}
              onChange={(e) => update({ ...state, sort: e.target.value as Sort, show: PAGE_SIZE })}
              className="min-h-11 cursor-pointer border border-line bg-paper px-3 text-sm text-ink focus:border-ink"
            >
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </label>
        </div>

        {active > 0 && <ActiveFilters state={state} facets={facets} onChange={update} onClear={reset} />}

        {shown.length > 0 ? (
          <>
            {/* The pieces' names are level-3 headings: this keeps the outline in order under the page title. */}
            <h2 className="sr-only">Pieces</h2>
            <ul
              ref={list}
              className="mt-2 grid grid-cols-2 gap-x-3 gap-y-10 md:grid-cols-3 md:gap-x-6 md:gap-y-14"
              onClickCapture={(e) => {
                if ((e.target as HTMLElement).closest("a")) sessionStorage.setItem(scrollKey(), String(window.scrollY));
              }}
            >
              {visible.map((p) => (
                <li key={p.slug}>
                  <ProductCard product={p} />
                </li>
              ))}
            </ul>
            {shown.length > visible.length && (
              <div className="mt-14 flex flex-col items-center gap-4">
                <p className="text-xs text-stone">
                  Showing {visible.length} of {shown.length}
                </p>
                <button type="button" onClick={loadMore} className="label min-h-12 border border-ink px-10 text-ink transition-colors duration-300 hover:bg-ink hover:text-paper">
                  Load more
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="mt-2 bg-ivory px-6 py-16 text-center">
            <p className="font-display text-2xl text-ink">Nothing matches these filters</p>
            <p className="mt-2 text-sm text-stone">Remove a filter, or clear them all to see every piece.</p>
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
              {SORTS.map((s) => (
                <Radio key={s.value} name="sort-mobile" checked={state.sort === s.value} onChange={() => update({ ...state, sort: s.value, show: PAGE_SIZE })} label={s.label} />
              ))}
            </div>
          </fieldset>
          {filters}
        </FilterSheet>
      )}
    </div>
  );
}

/** Every filter that is on, each removable on its own. */
function ActiveFilters({ state, facets, onChange, onClear }: { state: ListingState; facets: Facet[]; onChange: (s: ListingState) => void; onClear: () => void }) {
  const chips: { key: string; label: string; remove: () => void }[] = [];
  for (const facet of facets) {
    for (const option of facet.options.filter((o) => o.checked)) {
      chips.push({ key: `${facet.key}:${option.id}`, label: option.label, remove: () => onChange(togglePick(state, facet.key, option.id)) });
    }
  }
  if (state.price !== "any") chips.push({ key: "price", label: PRICES.find((p) => p.value === state.price)!.label, remove: () => onChange({ ...state, price: "any", show: PAGE_SIZE }) });
  if (state.inStock) chips.push({ key: "stock", label: "In stock", remove: () => onChange({ ...state, inStock: false, show: PAGE_SIZE }) });
  if (state.nickelFree) chips.push({ key: "nickel", label: "Nickel-free", remove: () => onChange({ ...state, nickelFree: false, show: PAGE_SIZE }) });

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <ul aria-label="Filters on" className="contents">
        {chips.map((c) => (
          <li key={c.key}>
            <button
              type="button"
              onClick={c.remove}
              className="inline-flex min-h-10 items-center gap-2 rounded-full border border-ink px-4 text-sm text-ink transition-colors hover:bg-ink hover:text-paper"
            >
              {c.label}
              <X className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden />
              <span className="sr-only">(remove filter)</span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={onClear} className="label ml-1 min-h-10 text-ink underline decoration-gold underline-offset-[6px]">
        Clear all
      </button>
    </div>
  );
}

function Filters({ state, facets, nickel, onChange }: { state: ListingState; facets: Facet[]; nickel: boolean; onChange: (s: ListingState) => void }) {
  const name = useId();
  const sizeLike = (key: FacetKey) => key === "size";
  return (
    <>
      {facets.map((facet) => (
        <fieldset key={facet.key}>
          <legend className="label mb-4 text-stone">{facet.label}</legend>
          <div className={sizeLike(facet.key) ? "grid grid-cols-3 gap-x-3" : "space-y-1"}>
            {facet.options.map((o) => (
              <label
                key={o.id}
                className={`flex min-h-11 items-center gap-3 text-sm ${o.count === 0 && !o.checked ? "cursor-not-allowed text-stone" : "cursor-pointer text-ink"}`}
              >
                <input
                  type="checkbox"
                  checked={o.checked}
                  disabled={o.count === 0 && !o.checked}
                  onChange={() => onChange(togglePick(state, facet.key, o.id))}
                  className="h-4 w-4 shrink-0 accent-ink"
                />
                <span>
                  {o.label}
                  <span className="ml-1 text-xs text-stone">({o.count})</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <fieldset>
        <legend className="label mb-4 text-stone">Price</legend>
        <div className="space-y-1">
          {PRICES.map((p) => (
            <Radio key={p.value} name={`price-${name}`} checked={state.price === p.value} onChange={() => onChange({ ...state, price: p.value as Price, show: PAGE_SIZE })} label={p.label} />
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="label mb-4 text-stone">Availability</legend>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink">
          <input type="checkbox" checked={state.inStock} onChange={(e) => onChange({ ...state, inStock: e.target.checked, show: PAGE_SIZE })} className="h-4 w-4 accent-ink" />
          In stock only
        </label>
        {nickel && (
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink">
            <input type="checkbox" checked={state.nickelFree} onChange={(e) => onChange({ ...state, nickelFree: e.target.checked, show: PAGE_SIZE })} className="h-4 w-4 accent-ink" />
            Nickel-free only
          </label>
        )}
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
        const items = [...e.currentTarget.querySelectorAll<HTMLElement>("button, input")].filter((el) => !(el as HTMLButtonElement).disabled);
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
