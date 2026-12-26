"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { WhatsAppIcon } from "@/components/ui/whatsapp-icon";
import { WishlistButton } from "@/components/wishlist/wishlist-button";
import { track } from "@/components/analytics/track";
import { openBagDrawer, updateBag } from "@/components/bag/bag-store";
import { addToBag, itemCount, MAX_PER_LINE } from "@/lib/bag";
import { productHref, type CatalogProduct } from "@/lib/catalog-types";
import { formatPKR } from "@/lib/money";

type Props = {
  product: Pick<CatalogProduct, "id" | "slug" | "name" | "line" | "category" | "shape" | "priceMinor" | "stock" | "sizes" | "optionName" | "priceFrom" | "variants" | "photos">;
  /**
   * WhatsApp chat links to the shop with this piece's name and address typed in: to order it, and
   * (when sold out) to ask for it back. Null until the shop's number is saved.
   */
  whatsapp: { order: string; notify: string } | null;
};

/**
 * Size choice, Add to bag, Buy now (straight to checkout), wishlist and WhatsApp ordering. On mobile a slim bar with the price
 * and Add to bag stays at the bottom once the main button scrolls out of view.
 * The bag lives in the browser; stock is held only once checkout starts.
 */
export function PurchasePanel({ product, whatsapp }: Props) {
  const router = useRouter();
  const { name, priceMinor, stock, sizes } = product;
  // The option chosen, by its variant's id.
  const [size, setSize] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [status, setStatus] = useState("");
  const [showBar, setShowBar] = useState(false);
  const mainButton = useRef<HTMLButtonElement>(null);

  const soldOut = stock === 0;
  const chosen = sizes?.find((s) => s.id === size);
  const choice = product.optionName ?? "Size";
  const price = chosen?.priceMinor ?? priceMinor;
  // Until a size is chosen, options at different prices show where they start.
  const from = Boolean(product.priceFrom) && !chosen;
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

  /**
   * Puts the chosen piece in the bag. With `once`, a piece (in this size) already in the bag is
   * left as it is. Returns "added", "present" (left as it was), "full" (already as many as can be
   * sold) or null when a size must be chosen first.
   */
  const putInBag = (once = false): "added" | "present" | "full" | null => {
    if (sizes && !size) {
      setError(true);
      document.getElementById("size-options")?.focus();
      return null;
    }
    setError(false);
    const variant = sizes ? product.variants.find((v) => v.id === size) : product.variants.find((v) => v.stock > 0);
    if (!variant) return null;

    let added = false;
    let present = false;
    updateBag((bag) => {
      if (once && bag.lines.some((l) => l.variantId === variant.id)) {
        present = true;
        return bag;
      }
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
            variantLabel: chosen?.full ?? null,
            priceMinor: variant.priceMinor ?? priceMinor,
            photo: product.photos?.[0]?.key,
          },
        },
        variant.stock,
      );
      added = itemCount(next) > before;
      return next;
    });
    if (present) return "present";
    if (added) {
      track("add_to_cart", { productId: product.id });
      setStatus("");
      return "added";
    }
    setStatus(`You already have the most we can sell of this piece (${Math.min(variant.stock, MAX_PER_LINE)}) in your bag.`);
    return "full";
  };

  const add = () => {
    // Added: the slide-out bag opens with the piece at its top (and says so, once). Otherwise the
    // status line below says why nothing changed.
    if (putInBag() === "added") openBagDrawer(`${name}${chosen ? `, ${chosen.full.toLowerCase()},` : ""}`);
  };

  /** Into the bag (unless it is already there) and straight to checkout, with the rest of the bag. */
  const buyNow = () => {
    if (putInBag(true) !== null) router.push("/checkout");
  };

  return (
    <div className="mt-8 space-y-6">
      {sizes && (
        <fieldset aria-describedby={error ? "size-error" : undefined} className="relative">
          <legend className="label mb-3 text-ink">{choice}{chosen && <span className="text-stone">: {chosen.label}</span>}</legend>
          {choice !== "Colour" && <Link href="/size-guide" className="absolute right-0 top-0 text-xs text-stone underline underline-offset-4 hover:text-ink">Size guide</Link>}
          <div id="size-options" tabIndex={-1} className="flex flex-wrap gap-2 focus:outline-none">
            {sizes.map((s) => {
              const out = s.stock === 0;
              return (
                <label
                  key={s.id}
                  className={`relative flex h-12 min-w-12 items-center justify-center border px-3 text-sm transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink ${
                    out
                      ? "cursor-not-allowed border-line text-stone line-through"
                      : size === s.id
                        ? "cursor-pointer border-ink bg-ink text-paper"
                        : "cursor-pointer border-line text-ink hover:border-ink"
                  }`}
                >
                  <input
                    type="radio"
                    name="ring-size"
                    value={s.id}
                    disabled={out}
                    checked={size === s.id}
                    aria-label={out ? `${s.label}, sold out` : s.label}
                    onChange={() => {
                      setSize(s.id);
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
            <p id="size-error" className="mt-3 text-sm text-alert">Choose a {choice.toLowerCase()} to continue.</p>
          )}
        </fieldset>
      )}

      {!soldOut && left > 0 && left <= 3 && (
        <p className="text-sm text-alert">Only {left} left{chosen ? ` in ${chosen.full.toLowerCase()}` : ""}</p>
      )}

      {product.priceFrom && (
        <p role="status" className="text-sm text-ink">
          {chosen ? `${chosen.full}: ${formatPKR(chosen.priceMinor)}` : `The price depends on the ${choice.toLowerCase()} you choose.`}
        </p>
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
        <WishlistButton productId={product.id} name={name} className="h-13 w-13 shrink-0 border border-line hover:border-ink" iconClassName="h-5 w-5" />
      </div>

      {!soldOut && (
        <button
          type="button"
          onClick={buyNow}
          className="label flex min-h-12 w-full items-center justify-center border border-ink text-ink transition-colors hover:bg-ink hover:text-paper"
        >
          Buy now
        </button>
      )}

      {soldOut ? (
        whatsapp ? (
          <a href={whatsapp.notify} target="_blank" rel="noreferrer" className="label flex min-h-12 items-center justify-center border border-ink text-ink transition-colors hover:bg-ink hover:text-paper">
            Tell me when it is back
            <span className="sr-only"> (opens WhatsApp)</span>
          </a>
        ) : (
          <Link href="/contact" className="label flex min-h-12 items-center justify-center border border-ink text-ink transition-colors hover:bg-ink hover:text-paper">
            Tell me when it is back
          </Link>
        )
      ) : whatsapp ? (
        <a href={whatsapp.order} target="_blank" rel="noreferrer" className="label flex min-h-12 items-center justify-center gap-2 text-ink underline-offset-4 hover:underline">
          <WhatsAppIcon className="h-4 w-4" />
          Order on WhatsApp
          <span className="sr-only"> (opens WhatsApp)</span>
        </a>
      ) : null}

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
              <p className="text-xs text-stone">{from && "From "}{formatPKR(price)}</p>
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
