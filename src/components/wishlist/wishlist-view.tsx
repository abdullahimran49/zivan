"use client";

import { useEffect, useState } from "react";
import { Heart } from "lucide-react";
import { ProductCard } from "@/components/product/product-card";
import { ButtonLink } from "@/components/ui/button-link";
import type { CatalogProduct } from "@/lib/catalog-types";
import { removeAll } from "@/lib/wishlist";
import { updateWishlist, useWishlist, useWishlistReady } from "./wishlist-store";

type Loaded = { key: string; products: CatalogProduct[]; unavailable: string[] };

/**
 * Shows the saved pieces with fresh details from the catalog. Unsaving a piece (its heart) takes it
 * off the page at once; pieces that are no longer for sale are counted and can be cleared.
 */
export function WishlistView() {
  const ready = useWishlistReady();
  const list = useWishlist();
  const ids = list.items.map((i) => i.productId);
  const key = [...ids].sort().join(",");
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // Fetch only when the set of saved pieces changes in a way the last answer does not cover:
  // removing a piece is answered from what is already here.
  const covered = loaded && ids.every((id) => loaded.products.some((p) => p.id === id) || loaded.unavailable.includes(id));
  useEffect(() => {
    if (!ready || ids.length === 0 || covered) return;
    const controller = new AbortController();
    fetch("/api/wishlist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }), signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .then((data: { products: CatalogProduct[]; unavailable: string[] }) => {
        setLoaded({ key, products: data.products, unavailable: data.unavailable });
        setFailed(false);
      })
      .catch((e) => {
        if (e?.name !== "AbortError") setFailed(true);
      });
    return () => controller.abort();
    // `key` stands for `ids`: refetch when the set of saved pieces changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, key, covered, attempt]);

  if (!ready) return <GridSkeleton count={4} />;

  if (ids.length === 0) {
    return (
      <div className="bg-ivory px-6 py-16 text-center md:py-24">
        <Heart className="mx-auto h-8 w-8 text-gold" strokeWidth={1.25} aria-hidden />
        <h2 className="mt-6 font-display text-2xl text-ink md:text-3xl">Nothing saved yet</h2>
        <p className="mx-auto mt-2 max-w-sm text-sm text-stone">Tap the heart on any piece to keep it here while you decide.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <ButtonLink href="/silver">Shop Silver</ButtonLink>
          <ButtonLink href="/fashion" variant="outline">
            Shop Fashion
          </ButtonLink>
        </div>
      </div>
    );
  }

  if (failed && !loaded) {
    return (
      <div role="alert" className="bg-ivory px-6 py-12 text-center">
        <p className="text-sm text-ink">We could not load your saved pieces just now. Your wishlist is safe on this device.</p>
        <button type="button" onClick={() => location.reload()} className="label mt-6 min-h-12 bg-ink px-8 text-paper transition-colors hover:bg-ink-soft">
          Try again
        </button>
      </div>
    );
  }

  if (!loaded) return <GridSkeleton count={Math.min(ids.length, 8)} />;

  const saved = new Set(ids);
  // Wishlist order (newest first), only pieces still saved.
  const shown = ids.map((id) => loaded.products.find((p) => p.id === id)).filter((p): p is CatalogProduct => Boolean(p));
  const gone = loaded.unavailable.filter((id) => saved.has(id));

  return (
    <>
      {failed && (
        // Pieces saved since the last answer (in another tab, say) could not be loaded: say so, keep the rest.
        <div role="alert" className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 border border-line px-4 py-3 text-sm text-ink">
          <p>Some saved pieces could not be loaded just now.</p>
          <button
            type="button"
            onClick={() => {
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
            className="min-h-11 underline decoration-gold underline-offset-4 hover:decoration-ink"
          >
            Try again
          </button>
        </div>
      )}
      <p className="text-sm text-stone">
        {shown.length} saved {shown.length === 1 ? "piece" : "pieces"}
      </p>
      {gone.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border border-line px-4 py-3 text-sm text-stone">
          <p>
            {gone.length === 1 ? "1 saved piece is" : `${gone.length} saved pieces are`} no longer available.
          </p>
          <button type="button" onClick={() => updateWishlist((l) => removeAll(l, gone))} className="min-h-11 text-ink underline decoration-gold underline-offset-4 hover:decoration-ink">
            Remove {gone.length === 1 ? "it" : "them"}
          </button>
        </div>
      )}
      <h2 className="sr-only">Saved pieces</h2>
      <ul className="mt-6 grid grid-cols-2 gap-x-3 gap-y-10 md:mt-8 md:grid-cols-3 md:gap-x-6 md:gap-y-14 lg:grid-cols-4">
        {shown.map((p) => (
          <li key={p.id}>
            <ProductCard product={p} />
          </li>
        ))}
      </ul>
    </>
  );
}

function GridSkeleton({ count }: { count: number }) {
  return (
    <div aria-busy="true" aria-label="Loading your saved pieces" className="grid grid-cols-2 gap-x-3 gap-y-10 md:grid-cols-3 md:gap-x-6 lg:grid-cols-4">
      {Array.from({ length: count }, (_, i) => (
        <div key={i}>
          <div className="aspect-[4/5] bg-mist motion-safe:animate-pulse" />
          <div className="mt-3 h-4 w-3/4 bg-mist motion-safe:animate-pulse" />
        </div>
      ))}
    </div>
  );
}
