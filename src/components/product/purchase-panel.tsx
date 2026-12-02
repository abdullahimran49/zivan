"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Heart, MessageCircle } from "lucide-react";
import { formatPKR } from "@/lib/money";

type Props = {
  name: string;
  priceMinor: number;
  stock: number;
  sizes?: { label: string; stock: number }[];
};

/**
 * Size choice, Add to bag, wishlist and WhatsApp ordering. On mobile a slim bar with the price
 * and Add to bag stays at the bottom once the main button scrolls out of view.
 * Mockup: adding only shows a confirmation; the bag and stock reservation come with the backend.
 */
export function PurchasePanel({ name, priceMinor, stock, sizes }: Props) {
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
    setStatus(`${name}${size ? `, size ${size},` : ""} added to your bag.`);
  };

  return (
    <div className="mt-8 space-y-6">
      {sizes && (
        <fieldset aria-describedby={error ? "size-error" : undefined}>
          <div className="mb-3 flex items-center justify-between">
            <legend className="label text-ink">Ring size{size && <span className="text-stone">: {size}</span>}</legend>
            <Link href="/size-guide" className="text-xs text-stone underline underline-offset-4 hover:text-ink">Size guide</Link>
          </div>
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
                    onChange={() => {
                      setSize(s.label);
                      setError(false);
                    }}
                    className="sr-only"
                  />
                  {s.label}
                  {out && <span className="sr-only">, sold out</span>}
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

      <p role="status" className={status ? "border border-line bg-ivory px-4 py-3 text-sm text-ink" : "sr-only"}>
        {status}
      </p>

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
