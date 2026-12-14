"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { Minus, Plus, X } from "lucide-react";
import { bagExtras, refreshBag, type BagQuote } from "@/app/(shop)/checkout/actions";
import { track } from "@/components/analytics/track";
import type { BagExtra } from "@/lib/catalog";
import { JewelPlaceholder } from "@/components/ui/jewel-placeholder";
import { photoUrl } from "@/lib/media/url";
import { ButtonLink } from "@/components/ui/button-link";
import { addToBag, itemCount, MAX_PER_LINE, removeFromBag, setQuantity, type Bag } from "@/lib/bag";
import { formatPKR } from "@/lib/money";
import { feesVary } from "@/lib/store-settings";
import { FreeDeliveryBar } from "./free-delivery-bar";
import { updateBag, useBag, useBagReady, useCartId } from "./bag-store";

const toLines = (bag: Bag) => bag.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity }));

/** The bag: lines with live prices and stock from the server, quantities, totals and the way to checkout. */
export function BagView() {
  const bag = useBag();
  const ready = useBagReady();
  const cartId = useCartId();
  const [quote, setQuote] = useState<BagQuote | null>(null);
  const [pending, startTransition] = useTransition();
  const key = JSON.stringify(toLines(bag));

  useEffect(() => {
    if (!ready) return;
    startTransition(async () => {
      setQuote(await refreshBag(JSON.parse(key), cartId()));
    });
  }, [key, ready, cartId]);

  if (!ready) return <p className="py-16 text-center text-sm text-stone">Loading your bag…</p>;

  if (bag.lines.length === 0) {
    return (
      <div className="py-16 text-center">
        <p className="font-display text-2xl text-ink">Your bag is empty</p>
        <p className="mt-2 text-sm text-stone">Find something you will wear every day.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <ButtonLink href="/silver">Shop Silver</ButtonLink>
          <ButtonLink href="/fashion" variant="outline">Shop Fashion</ButtonLink>
        </div>
      </div>
    );
  }

  const priced = new Map(quote?.lines.map((l) => [l.variantId, l]));
  const problems = quote ? bag.lines.filter((l) => {
    const p = priced.get(l.variantId);
    return !p || p.available < l.quantity;
  }) : [];
  const priceChanged = quote ? bag.lines.some((l) => {
    const p = priced.get(l.variantId);
    return p && p.priceMinor !== l.snapshot.priceMinor;
  }) : false;
  const canCheckout = quote !== null && !pending && problems.length === 0;
  const toFree = quote ? quote.freeShippingThresholdMinor - quote.subtotalMinor : 0;

  return (
    <div className="lg:grid lg:grid-cols-[1fr_380px] lg:gap-16">
      <div>
        <section aria-label="Items in your bag">
          <ul className="divide-y divide-line border-y border-line">
            {bag.lines.map((l) => {
              const p = priced.get(l.variantId);
              const gone = quote !== null && !p;
              const max = Math.min(p?.available ?? l.quantity, MAX_PER_LINE);
              const price = p?.priceMinor ?? l.snapshot.priceMinor;
              return (
                <li key={l.variantId} className="flex gap-4 py-5">
                  <Link href={l.snapshot.href} className="block w-24 shrink-0 md:w-28">
                    {l.snapshot.photo ? (
                      // eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP from R2
                      <img src={photoUrl(l.snapshot.photo, 480)} alt={l.snapshot.name} width={112} height={140} className="aspect-[4/5] w-full bg-ivory object-cover" />
                    ) : (
                      <JewelPlaceholder shape={l.snapshot.shape} line={l.snapshot.line} label={l.snapshot.name} className="aspect-[4/5]" />
                    )}
                  </Link>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link href={l.snapshot.href} className="font-display text-lg leading-snug text-ink hover:underline">{l.snapshot.name}</Link>
                        {l.snapshot.variantLabel && <p className="text-xs text-stone">{l.snapshot.variantLabel}</p>}
                      </div>
                      <button
                        type="button"
                        onClick={() => updateBag((b) => removeFromBag(b, l.variantId))}
                        aria-label={`Remove ${l.snapshot.name}${l.snapshot.variantLabel ? `, ${l.snapshot.variantLabel}` : ""} from your bag`}
                        className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center text-stone hover:text-ink"
                      >
                        <X className="h-4 w-4" strokeWidth={1.5} aria-hidden />
                      </button>
                    </div>

                    {gone ? (
                      <p className="mt-2 text-sm text-alert">No longer available. Please remove it to check out.</p>
                    ) : (
                      <div className="mt-auto flex items-end justify-between gap-3 pt-3">
                        <Stepper
                          name={l.snapshot.name}
                          quantity={l.quantity}
                          max={max}
                          onChange={(q) => updateBag((b) => setQuantity(b, l.variantId, q, Math.max(max, 1)))}
                        />
                        <p className="text-sm text-ink">{formatPKR(price * l.quantity)}</p>
                      </div>
                    )}
                    {p && p.available > 0 && p.available < l.quantity && (
                      <p className="mt-2 text-sm text-alert">Only {p.available} left. Please lower the quantity.</p>
                    )}
                    {p && p.available === 0 && <p className="mt-2 text-sm text-alert">Sold out. Please remove it to check out.</p>}
                  </div>
                </li>
              );
            })}
          </ul>
          <Link href="/" className="label mt-6 inline-block border-b border-ink pb-1 text-ink">Continue shopping</Link>
        </section>
      </div>

      <aside aria-label="Order summary" className="mt-10 lg:mt-0">
        <div className="bg-ivory p-6 lg:sticky lg:top-28">
          <h2 className="font-display text-2xl text-ink">Summary</h2>
          <dl className="mt-5 space-y-3 text-sm">
            <div className="flex justify-between">
              <dt className="text-stone">Subtotal ({itemCount(bag)} {itemCount(bag) === 1 ? "item" : "items"})</dt>
              <dd className="text-ink">{quote ? formatPKR(quote.subtotalMinor) : "…"}</dd>
            </div>
            {quote && quote.discountMinor > 0 && (
              <div className="flex justify-between gap-4">
                <dt className="text-stone">{quote.discountName}</dt>
                <dd className="shrink-0 text-ink">−{formatPKR(quote.discountMinor)}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-stone">Delivery{quote && quote.discountName && quote.discountMinor === 0 && quote.shippingMinor === 0 ? ` (${quote.discountName})` : ""}</dt>
              <dd className="text-ink">{quote ? (quote.shippingMinor === 0 ? "Free" : formatPKR(quote.shippingMinor)) : "…"}</dd>
            </div>
            <div className="flex justify-between border-t border-line pt-3 text-base">
              <dt className="text-ink">Total</dt>
              <dd className="text-ink">{quote ? formatPKR(quote.totalMinor) : "…"}</dd>
            </div>
          </dl>
          {quote && quote.shippingMinor > 0 && feesVary(quote.delivery) && (
            <p className="mt-4 text-xs text-stone">Delivery depends on your city. You will see the exact fee at checkout.</p>
          )}
          {quote && <FreeDeliveryBar subtotalMinor={quote.subtotalMinor} thresholdMinor={quote.freeShippingThresholdMinor} className="mt-5" />}
          <p aria-live="polite" className="mt-4 text-xs text-stone">
            {priceChanged ? "Some prices have changed since you added these pieces. The prices shown are current." : ""}
          </p>
          {canCheckout ? (
            <ButtonLink href="/checkout" className="mt-6 w-full">Checkout</ButtonLink>
          ) : (
            <button type="button" disabled className="label mt-6 min-h-13 w-full cursor-not-allowed bg-mist px-8 text-stone">
              {quote && problems.length > 0 ? "Fix your bag to check out" : "Checking prices…"}
            </button>
          )}
          <p className="mt-4 text-center text-xs text-stone">Cash on delivery across Pakistan</p>
        </div>
      </aside>
      {/* Below the summary on a phone, so the way to checkout comes first; full width on a computer. */}
      <div className="lg:col-span-2">{quote && <BagExtras linesKey={key} toFreeMinor={Math.max(0, toFree)} />}</div>
    </div>
  );
}

function Stepper({ name, quantity, max, onChange }: { name: string; quantity: number; max: number; onChange: (q: number) => void }) {
  return (
    <div role="group" aria-label={`Quantity of ${name}`} className="flex items-center border border-line">
      <button type="button" onClick={() => onChange(quantity - 1)} aria-label="One less" className="flex h-11 w-11 items-center justify-center text-ink hover:bg-ivory">
        <Minus className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden />
      </button>
      <output aria-live="polite" aria-label={`Quantity ${quantity}`} className="min-w-8 text-center text-sm text-ink">{quantity}</output>
      <button
        type="button"
        onClick={() => onChange(quantity + 1)}
        disabled={quantity >= max}
        aria-label="One more"
        className="flex h-11 w-11 items-center justify-center text-ink hover:bg-ivory disabled:cursor-not-allowed disabled:text-line"
      >
        <Plus className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden />
      </button>
    </div>
  );
}

/**
 * "Add to your order": small extras that go with the bag, each added in one tap (rule in
 * src/lib/upsell.ts). Pieces that would make delivery free come first. Asked again whenever the
 * bag changes, so a piece just added drops out of the row.
 */
function BagExtras({ linesKey, toFreeMinor }: { linesKey: string; toFreeMinor: number }) {
  const [extras, setExtras] = useState<BagExtra[]>([]);
  const [added, setAdded] = useState("");

  useEffect(() => {
    let live = true;
    bagExtras(JSON.parse(linesKey), toFreeMinor).then((x) => live && setExtras(x)).catch(() => live && setExtras([]));
    return () => {
      live = false;
    };
  }, [linesKey, toFreeMinor]);

  const add = (x: BagExtra) => {
    updateBag((b) =>
      addToBag(
        b,
        { variantId: x.variantId, quantity: 1, snapshot: { productId: x.productId, name: x.name, href: x.href, line: x.line, shape: x.shape, variantLabel: null, priceMinor: x.priceMinor, photo: x.photo?.key } },
        x.stock,
      ),
    );
    track("add_to_cart", { productId: x.productId });
    setAdded(`${x.name} added to your bag.`);
  };

  return (
    <>
      <p role="status" className="sr-only">{added}</p>
      {extras.length > 0 && (
        <section aria-labelledby="bag-extras-title" className="mt-12">
          <h2 id="bag-extras-title" className="font-display text-2xl text-ink">Add to your order</h2>
          <ul className="mt-5 grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-4">
            {extras.map((x) => (
              <li key={x.variantId} className="flex flex-col">
                <Link href={x.href} className="block" tabIndex={-1} aria-hidden>
                  {x.photo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP from R2
                    <img src={photoUrl(x.photo.key, 480)} alt="" width={240} height={300} className="aspect-[4/5] w-full bg-ivory object-cover" />
                  ) : (
                    <JewelPlaceholder shape={x.shape} line={x.line} label="" className="aspect-[4/5]" />
                  )}
                </Link>
                <Link href={x.href} className="mt-3 font-display text-base leading-snug text-ink hover:underline">{x.name}</Link>
                <p className="text-xs text-stone">{x.material}</p>
                <p className="mt-1 text-sm text-ink">
                  {formatPKR(x.priceMinor)}
                  {x.compareAtMinor && <span className="ml-2 text-xs text-stone line-through"><span className="sr-only">was </span>{formatPKR(x.compareAtMinor)}</span>}
                </p>
                <button
                  type="button"
                  onClick={() => add(x)}
                  aria-label={`Add ${x.name} to your bag`}
                  className="label mt-3 min-h-11 border border-ink text-ink transition-colors hover:bg-ink hover:text-paper"
                >
                  Add
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
