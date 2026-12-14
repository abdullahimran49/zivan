"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Heart, MessageCircle } from "lucide-react";
import { track } from "@/components/analytics/track";
import { updateBag } from "@/components/bag/bag-store";
import { addToBag, itemCount, MAX_PER_LINE } from "@/lib/bag";
import { productHref, type CatalogProduct } from "@/lib/catalog-types";
import { formatPKR } from "@/lib/money";

type Props = {
  product: Pick<CatalogProduct, "id" | "slug" | "name" | "line" | "category" | "shape" | "priceMinor" | "stock" | "sizes" | "variants" | "photos">;
};

/**
 * Size choice, Add to bag, wishlist and WhatsApp ordering. On mobile a slim bar with the price
 * and Add to bag stays at the bottom once the main button scrolls out of view.
 * The bag lives in the browser; stock is held only once checkout starts.
 */
export function PurchasePanel({ product }: Props) {
  const { name, priceMinor, stock, sizes } = product;
  const [size, setSize] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [status, setStatus] = useState("");
  const [saved, setSaved] = useState(false);
  const [showBar, setShowBar] = useState(false);
  const mainButton = useRef<HTMLButtonElement>(null);

  const soldOut = stock === 0;
  const chosen = sizes?.find((s) => s.label === size);
  const left = chosen ? chosen.stock : stock;

  useEffect(() => {
    // A scroll check rather than an IntersectionObserver: a fast fling can jump straight past the
    // button without it ever intersecting, and the observer would then never report a change.
    let frame = 0;
    const check = () => {
      frame = 0;
      const el = mainButton.current;
      if (el) setShowBar(el.getBoundingClientRect().bottom < 0);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    check();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  const add = () => {
    if (sizes && !size) {
      setError(true);
      document.getElementById("size-options")?.focus();
      return;
    }
    setError(false);
    const variant = sizes ? product.variants.find((v) => v.label === size) : product.variants.find((v) => v.stock > 0);
    if (!variant) return;

    let added = false;
    updateBag((bag) => {
      const before = itemCount(bag);
      const next = addToBag(
        bag,
        {
          variantId: variant.id,
          quantity: 1,
          snapshot: {
            productId: product.id,
            name,
            href: productHref(product),
            line: product.line,
            shape: product.shape,
            variantLabel: sizes && variant.label ? `Size ${variant.label}` : null,
            priceMinor,
            photo: product.photos?.[0]?.key,
          },
        },
        variant.stock,
      );
      added = itemCount(next) > before;
      return next;
    });
    if (added) track("add_to_cart", { productId: product.id });
    setStatus(
      added
        ? `${name}${size ? `, size ${size},` : ""} added to your bag.`
        : `You already have the most we can sell of this piece (${Math.min(variant.stock, MAX_PER_LINE)}) in your bag.`,
    );
  };

  return (
    <div className="mt-8 space-y-6">
      {sizes && (
        <fieldset aria-describedby={error ? "size-error" : undefined} className="relative">
          <legend className="label mb-3 text-ink">Ring size{size && <span className="text-stone">: {size}</span>}</legend>
          <Link href="/size-guide" className="absolute right-0 top-0 text-xs text-stone underline underline-offset-4 hover:text-ink">Size guide</Link>
          <div id="size-options" tabIndex={-1} className="flex flex-wrap gap-2 focus:outline-none">
            {sizes.map((s) => {
              const out = s.stock === 0;
              return (
                <label
                  key={s.label}
                  className={`relative flex h-12 min-w-12 items-center justify-center border px-3 text-sm transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink ${
                    out
                      ? "cursor-not-allowed border-line text-stone line-through"
                      : size === s.label
                        ? "cursor-pointer border-ink bg-ink text-paper"
                        : "cursor-pointer border-line text-ink hover:border-ink"
                  }`}
                >
                  <input
                    type="radio"
                    name="ring-size"
                    value={s.label}
                    disabled={out}
                    checked={size === s.label}
                    aria-label={out ? `${s.label}, sold out` : s.label}
                    onChange={() => {
                      setSize(s.label);
                      setError(false);
                    }}
                    className="sr-only"
                  />
                  <span aria-hidden>{s.label}</span>
                </label>
              );
            })}
          </div>
          {error && (
            <p id="size-error" className="mt-3 text-sm text-alert">Choose a ring size to continue.</p>
          )}
        </fieldset>
      )}

      {!soldOut && left > 0 && left <= 3 && (
        <p className="text-sm text-alert">Only {left} left{chosen ? ` in size ${chosen.label}` : ""}</p>
      )}

      <div className="flex gap-3">
        <button
          ref={mainButton}
          type="button"
          onClick={add}
          disabled={soldOut}
          className="label min-h-13 flex-1 bg-ink px-8 text-paper transition-colors hover:bg-ink-soft disabled:cursor-not-allowed disabled:bg-mist disabled:text-stone"
        >
          {soldOut ? "Sold out" : "Add to bag"}
        </button>
        <button
          type="button"
          onClick={() => setSaved((v) => !v)}
          aria-pressed={saved}
          aria-label={saved ? `Remove ${name} from wishlist` : `Add ${name} to wishlist`}
          className="flex h-13 w-13 items-center justify-center border border-line text-ink transition-colors hover:border-ink"
        >
          <Heart className={`h-5 w-5 ${saved ? "fill-ink" : ""}`} strokeWidth={1.25} aria-hidden />
        </button>
      </div>

      {soldOut ? (
        <Link href="/contact" className="label flex min-h-12 items-center justify-center border border-ink text-ink transition-colors hover:bg-ink hover:text-paper">
          Tell me when it is back
        </Link>
      ) : (
        /* Points to the WhatsApp number with the product name prefilled once the client confirms it. */
        <Link href="/contact" className="label flex min-h-12 items-center justify-center gap-2 border border-line text-ink transition-colors hover:border-ink">
          <MessageCircle className="h-4 w-4" strokeWidth={1.25} aria-hidden />
          Order on WhatsApp
        </Link>
      )}

      <div role="status" className={status ? "flex items-center justify-between gap-4 border border-line bg-ivory px-4 py-3 text-sm text-ink" : "sr-only"}>
        <p>{status}</p>
        {status && (
          <Link href="/bag" className="label shrink-0 border-b border-ink pb-0.5 text-ink">
            View bag
          </Link>
        )}
      </div>

      {/* Mobile sticky bar */}
      {!soldOut && (
        <div
          aria-hidden={!showBar}
          className={`fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper px-4 py-3 transition-transform duration-300 lg:hidden ${
            showBar ? "translate-y-0" : "pointer-events-none translate-y-full"
          }`}
        >
          <div className="flex items-center gap-4">
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-base text-ink">{name}</p>
              <p className="text-xs text-stone">{formatPKR(priceMinor)}</p>
            </div>
            <button type="button" onClick={add} tabIndex={showBar ? 0 : -1} className="label min-h-12 bg-ink px-6 text-paper">
              Add to bag
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
