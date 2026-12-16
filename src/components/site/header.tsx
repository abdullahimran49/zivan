"use client";

import Link from "next/link";
import { useEffect, useRef, useState, Suspense } from "react";
import { Heart, Menu, Search, ShoppingBag, Sparkles, User, X } from "lucide-react";
import { openAssistant } from "@/components/assistant/assistant-store";
import { Wordmark } from "@/components/brand/logo";
import { JewelPlaceholder } from "@/components/ui/jewel-placeholder";
import { openBagDrawer, useBag } from "@/components/bag/bag-store";
import { SearchPanel } from "./search-panel";
import { useWishlist } from "@/components/wishlist/wishlist-store";
import { WishlistAnnouncer } from "@/components/wishlist/wishlist-button";
import { WishlistSync } from "@/components/wishlist/wishlist-sync";
import { itemCount } from "@/lib/bag";
import { menuColumns, type MenuCollection } from "@/lib/menu";
import type { JewelShape, Line } from "@/lib/catalog-types";

type MenuLine = {
  key: Line;
  label: string;
  href: string;
  feature: { title: string; shape: JewelShape };
};

const categories = ["Rings", "Necklaces", "Earrings", "Bracelets", "Anklets", "Sets"];
export type MenuCollections = Record<Line, MenuCollection[]>;
type MenuItem = { label: string; href: string };

const menuLines: MenuLine[] = [
  { key: "silver", label: "Silver", href: "/silver", feature: { title: "The Noor collection", shape: "earring" } },
  { key: "fashion", label: "Fashion", href: "/fashion", feature: { title: "Layer it up", shape: "necklace" } },
];

const simpleLinks = [
  { label: "New in", href: "/new" },
  { label: "Gifts", href: "/gifts" },
  { label: "Journal", href: "/journal" },
];

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

const noCollections: MenuCollections = { silver: [], fashion: [] };
let menuRequest: Promise<MenuCollections> | null = null;

/**
 * Featured collections, chosen by staff in the dashboard, from /api/menu: fetched the first time a
 * menu opens, then kept for the visit. Not passed from the layout, so catalog edits do not re-render
 * every page, and not fetched on every page view. null until loaded; empty lists if it fails.
 */
function useMenuCollections(wanted: boolean) {
  const [collections, setCollections] = useState<MenuCollections | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    menuRequest ??= fetch("/api/menu")
      .then((r) => (r.ok ? (r.json() as Promise<MenuCollections>) : noCollections))
      .then((m) => (Array.isArray(m?.silver) && Array.isArray(m?.fashion) ? m : noCollections))
      .catch(() => {
        menuRequest = null; // try again on the next page
        return noCollections;
      });
    menuRequest.then((m) => live && setCollections(m));
    return () => {
      live = false;
    };
  }, [wanted]);
  return collections;
}

export function Header({ assistant = false }: { assistant?: boolean }) {
  const [open, setOpen] = useState<Line | null>(null);
  const [drawer, setDrawer] = useState(false);
  const loaded = useMenuCollections(open !== null || drawer);
  const collections = loaded ?? noCollections;
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  const [searching, setSearching] = useState(false);
  const searchOpener = useRef<HTMLElement | null>(null);

  // The search buttons are links to /search, so search works before JavaScript loads; once it has, they open the panel.
  const openSearch = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    searchOpener.current = e.currentTarget;
    setOpen(null);
    setSearching(true);
  };
  const closeSearch = () => {
    setSearching(false);
    searchOpener.current?.focus();
  };

  useEffect(() => {
    document.body.style.overflow = drawer ? "hidden" : "";
    // Move focus into the drawer when it opens and back to the menu button when it closes.
    if (drawer) closeButton.current?.focus();
    else if (wasOpen.current) menuButton.current?.focus();
    wasOpen.current = drawer;
    return () => {
      document.body.style.overflow = "";
    };
  }, [drawer]);

  // Keep Tab and Shift+Tab inside the open drawer.
  const trapFocus = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab" || !panel.current) return;
    const items = panel.current.querySelectorAll<HTMLElement>("a[href], button, summary");
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const active = menuLines.find((l) => l.key === open);
  const activeColumns = active ? menuColumns(active.href, collections[active.key]) : { collections: [], prices: [] };

  return (
    <header
      className="sticky top-0 z-40 border-b border-line bg-paper"
      onMouseLeave={() => setOpen(null)}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setOpen(null);
          setDrawer(false);
        }
      }}
    >
      <div className="mx-auto grid h-16 max-w-[1440px] grid-cols-[1fr_auto_1fr] items-center px-4 md:h-20 md:px-10">
        {/* Left: menu button (mobile) / navigation (desktop) */}
        <div className="flex items-center">
          <button ref={menuButton} type="button" className="-ml-2 flex h-11 w-11 items-center justify-center lg:hidden" aria-label="Open menu" aria-expanded={drawer} onClick={() => setDrawer(true)}>
            <Menu className="h-5 w-5" strokeWidth={1.25} />
          </button>
          <Link href="/search" onClick={openSearch} className="flex h-11 w-11 items-center justify-center lg:hidden" aria-label="Search" aria-haspopup="dialog">
            <Search className="h-5 w-5" strokeWidth={1.25} />
          </Link>
          <nav aria-label="Main" className="hidden lg:block">
            <ul className="flex items-center gap-8">
              {menuLines.map((l) => (
                <li key={l.key}>
                  <Link
                    href={l.href}
                    className={`label relative py-7 transition-colors ${open === l.key ? "text-ink" : "text-ink/80 hover:text-ink"}`}
                    onMouseEnter={() => setOpen(l.key)}
                    onFocus={() => setOpen(l.key)}
                    aria-expanded={open === l.key}
                  >
                    {l.label}
                    <span className={`absolute inset-x-0 bottom-5 h-px bg-gold transition-transform duration-300 ${open === l.key ? "scale-x-100" : "scale-x-0"}`} />
                  </Link>
                </li>
              ))}
              {simpleLinks.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="label py-7 text-ink/80 transition-colors hover:text-ink" onMouseEnter={() => setOpen(null)}>
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        {/* Centre: logo */}
        <Link href="/" aria-label="ZIVAN home" className="block">
          <Wordmark priority className="w-[104px] md:w-[132px]" />
        </Link>

        {/* Right: icons */}
        <div className="flex items-center justify-end">
          {assistant && (
            <button type="button" onClick={() => openAssistant()} aria-haspopup="dialog" className="label mr-2 hidden h-11 items-center gap-2 px-3 text-ink/80 transition-colors hover:text-ink lg:flex">
              <Sparkles className="h-4 w-4 text-gold" strokeWidth={1.5} aria-hidden />
              Ask ZIVAN
            </button>
          )}
          <Link href="/search" onClick={openSearch} className="hidden h-11 w-11 items-center justify-center lg:flex" aria-label="Search" aria-haspopup="dialog">
            <Search className="h-5 w-5" strokeWidth={1.25} />
          </Link>
          <WishlistLink />
          <Link href="/account" className="hidden h-11 w-11 items-center justify-center sm:flex" aria-label="Account">
            <User className="h-5 w-5" strokeWidth={1.25} />
          </Link>
          <BagLink />
        </div>
      </div>

      {/* Desktop mega-menu */}
      {active && (
        <div className="absolute inset-x-0 top-full hidden border-b border-line bg-paper lg:block animate-fade-up">
          <div className="mx-auto grid max-w-[1440px] grid-cols-[1fr_1fr_1fr_1.4fr] gap-10 px-10 py-10">
            <MenuColumn title="Categories" items={categories.map((c) => ({ label: c, href: `${active.href}/${slug(c)}` }))} />
            {activeColumns.collections.length > 0 || !loaded ? (
              <MenuColumn title="Collections" items={activeColumns.collections} />
            ) : (
              <MenuColumn title="Gifts" items={[{ label: "Gift edits", href: "/gifts" }, { label: "Sets", href: "/sets" }, { label: "New in", href: "/new" }]} />
            )}
            <MenuColumn title="Shop by price" items={activeColumns.prices} />
            <Link href={active.href} className="group block">
              <JewelPlaceholder shape={active.feature.shape} line={active.key} label={active.feature.title} className="aspect-[16/10]" />
              <p className="mt-3 font-display text-xl text-ink">{active.feature.title}</p>
              <p className="label mt-1 text-stone transition-colors group-hover:text-ink">Discover</p>
            </Link>
          </div>
        </div>
      )}

      <WishlistAnnouncer />
      {/* Reads the page address, which is only known at request time: a Suspense hole keeps pages prerendered. */}
      <Suspense fallback={null}>
        <WishlistSync />
      </Suspense>
      {searching && <SearchPanel onClose={closeSearch} assistant={assistant} />}

      {/* Mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-ink/30" onClick={() => setDrawer(false)} />
          <div ref={panel} onKeyDown={trapFocus} className="absolute inset-y-0 left-0 flex w-[86%] max-w-sm flex-col overflow-y-auto bg-paper animate-fade-up">
            <div className="flex h-16 items-center justify-between border-b border-line px-4">
              <Wordmark className="w-[96px]" />
              <button ref={closeButton} type="button" className="-mr-2 flex h-11 w-11 items-center justify-center" aria-label="Close menu" onClick={() => setDrawer(false)}>
                <X className="h-5 w-5" strokeWidth={1.25} />
              </button>
            </div>
            <nav aria-label="Mobile" className="flex-1 px-6 py-6">
              {menuLines.map((l) => (
                <details key={l.key} className="group border-b border-line py-4">
                  <summary className="flex cursor-pointer list-none items-center [&::-webkit-details-marker]:hidden justify-between font-display text-2xl text-ink">
                    {l.label === "Silver" ? "Silver Jewelry" : "Fashion Jewelry"}
                    <span className="text-xl text-stone transition-transform group-open:rotate-45">+</span>
                  </summary>
                  <ul className="mt-4 grid grid-cols-2 gap-y-3">
                    {categories.map((c) => (
                      <li key={c}>
                        <Link href={`${l.href}/${slug(c)}`} className="text-sm text-ink" onClick={() => setDrawer(false)}>
                          {c}
                        </Link>
                      </li>
                    ))}
                  </ul>
                  {(() => {
                    const columns = menuColumns(l.href, collections[l.key]);
                    return (
                      <>
                        {columns.collections.length > 0 && (
                          <>
                            <p className="label mt-5 text-stone">Collections</p>
                            <ul className="mt-3 space-y-3">
                              {columns.collections.map((c) => (
                                <li key={c.href}>
                                  <Link href={c.href} className="text-sm text-ink" onClick={() => setDrawer(false)}>
                                    {c.label}
                                  </Link>
                                </li>
                              ))}
                            </ul>
                          </>
                        )}
                        <p className="label mt-5 text-stone">Shop by price</p>
                        <ul className="mt-3 grid grid-cols-2 gap-y-3">
                          {columns.prices.map((p) => (
                            <li key={p.href}>
                              <Link href={p.href} className="text-sm text-ink" onClick={() => setDrawer(false)}>
                                {p.label}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </>
                    );
                  })()}
                </details>
              ))}
              <ul className="mt-6 space-y-4">
                {simpleLinks.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="label text-ink" onClick={() => setDrawer(false)}>
                      {l.label}
                    </Link>
                  </li>
                ))}
                <li><Link href="/account" className="label text-ink" onClick={() => setDrawer(false)}>Account</Link></li>
                <li><Link href="/wishlist" className="label text-ink" onClick={() => setDrawer(false)}>Wishlist</Link></li>
                <li><Link href="/track" className="label text-ink" onClick={() => setDrawer(false)}>Track your order</Link></li>
                {assistant && (
                  <li>
                    <button
                      type="button"
                      className="label flex items-center gap-2 text-ink"
                      onClick={() => {
                        setDrawer(false);
                        openAssistant();
                      }}
                    >
                      <Sparkles className="h-4 w-4 text-gold" strokeWidth={1.5} aria-hidden />
                      Ask ZIVAN
                    </button>
                  </li>
                )}
              </ul>
            </nav>
          </div>
        </div>
      )}
    </header>
  );
}

function WishlistLink() {
  const count = useWishlist().items.length;
  return (
    <Link href="/wishlist" className="relative flex h-11 w-11 items-center justify-center" aria-label={count === 0 ? "Wishlist" : `Wishlist, ${count} saved`}>
      <Heart className="h-5 w-5" strokeWidth={1.25} />
      {count > 0 && (
        <span aria-hidden className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-ink px-1 text-[0.6rem] text-paper">
          {count > 9 ? "9+" : count}
        </span>
      )}
    </Link>
  );
}

function BagLink() {
  const count = itemCount(useBag());
  const label = count === 0 ? "Bag, empty" : `Bag, ${count} ${count === 1 ? "item" : "items"}`;
  return (
    <Link
      href="/bag"
      // Opens the slide-out bag; still a link to the full bag (new tab, no script, or on the bag and checkout pages).
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        if (/^\/(bag|checkout)(\/|$)/.test(window.location.pathname)) return;
        e.preventDefault();
        openBagDrawer();
      }}
      className="relative -mr-2 flex h-11 w-11 items-center justify-center"
      aria-label={label}
      aria-haspopup="dialog"
    >
      <ShoppingBag className="h-5 w-5" strokeWidth={1.25} />
      {count > 0 && (
        <span aria-hidden className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-ink px-1 text-[0.6rem] text-paper">
          {count > 9 ? "9+" : count}
        </span>
      )}
    </Link>
  );
}

function MenuColumn({ title, items }: { title: string; items: MenuItem[] }) {
  return (
    <div>
      <p className="label mb-5 text-stone">{title}</p>
      <ul className="space-y-3">
        {items.map((item) => (
          <li key={item.href}>
            <Link href={item.href} className="text-sm text-ink transition-colors hover:text-stone">
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
