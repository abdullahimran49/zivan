"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { X } from "lucide-react";
import { refreshBag, type BagQuote } from "@/app/(shop)/checkout/actions";
import { JewelPlaceholder } from "@/components/ui/jewel-placeholder";
import { ButtonLink } from "@/components/ui/button-link";
import { itemCount, removeFromBag, type Bag } from "@/lib/bag";
import { photoUrl } from "@/lib/media/url";
import { formatPKR } from "@/lib/money";
import { closeBagDrawer, updateBag, useBag, useBagDrawer, useBagReady, useCartId } from "./bag-store";

const toLines = (bag: Bag) => bag.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity }));

/**
 * The slide-out bag (plan v2, Cart: "Slide-out drawer plus full page"). Opens after Add to bag and
 * from the header's bag icon: the pieces, the subtotal at today's prices, how far it is to free
 * delivery, and the way to checkout. A native modal <dialog>, so focus stays inside, Escape closes
 * it and focus goes back to the button that opened it. Quantities and stock problems are handled
 * on the full bag page.
 */
export function BagDrawer() {
  const state = useBagDrawer();
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);

  // Open and close with the shared state; any navigation (Checkout, View bag, a piece) closes it.
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (state.open && !d.open) d.showModal();
    if (!state.open && d.open) d.close();
  }, [state.open]);
  useEffect(() => closeBagDrawer(), [pathname]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="bag-drawer-title"
      onClose={closeBagDrawer}
      // A click on the dimmed page beside the panel closes it.
      onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
      className="m-0 ml-auto h-dvh max-h-none w-full max-w-md bg-paper p-0 text-ink backdrop:bg-ink/40 open:flex open:animate-slide-in open:flex-col"
    >
      {state.open && <DrawerBody added={state.added} onClose={() => dialog.current?.close()} />}
    </dialog>
  );
}

function DrawerBody({ added, onClose }: { added: string | null; onClose: () => void }) {
  const bag = useBag();
  const ready = useBagReady();
  const cartId = useCartId();
  const [quote, setQuote] = useState<BagQuote | null>(null);
  const [, startTransition] = useTransition();
  const key = JSON.stringify(toLines(bag));

  useEffect(() => {
    if (!ready || bag.lines.length === 0) return;
    startTransition(async () => setQuote(await refreshBag(JSON.parse(key), cartId())));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key stands for the lines
  }, [key, ready, cartId]);

  const count = itemCount(bag);
  const priced = new Map(quote?.lines.map((l) => [l.variantId, l]));
  const subtotal = quote?.subtotalMinor ?? bag.lines.reduce((n, l) => n + l.snapshot.priceMinor * l.quantity, 0);
  const threshold = quote?.freeShippingThresholdMinor ?? null;
  const toFree = threshold === null ? null : Math.max(0, threshold - subtotal);

  return (
    <>
      <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-3">
        <h2 id="bag-drawer-title" className="font-display text-2xl">
          Your bag{count > 0 && <span className="text-stone"> ({count})</span>}
        </h2>
        <button type="button" onClick={onClose} className="-mr-2 flex h-11 w-11 items-center justify-center text-ink hover:bg-ivory" aria-label="Close the bag">
          <X className="h-5 w-5" strokeWidth={1.5} aria-hidden />
        </button>
      </div>

      <p role="status" className={added ? "border-b border-line bg-ivory px-5 py-3 text-sm text-ink" : "sr-only"}>
        {added ? `${added} added to your bag.` : ""}
      </p>

      {bag.lines.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center px-5 text-center">
          <p className="font-display text-2xl">Your bag is empty</p>
          <p className="mt-2 text-sm text-stone">Find something you will wear every day.</p>
          <ButtonLink href="/silver" className="mt-6">Shop Silver</ButtonLink>
        </div>
      ) : (
        <>
          <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto px-5" aria-label="Pieces in your bag">
            {bag.lines.map((l) => {
              const price = priced.get(l.variantId)?.priceMinor ?? l.snapshot.priceMinor;
              const label = `${l.snapshot.name}${l.snapshot.variantLabel ? `, ${l.snapshot.variantLabel}` : ""}`;
              return (
                <li key={l.variantId} className="flex gap-4 py-4">
                  <Link href={l.snapshot.href} className="block w-16 shrink-0" tabIndex={-1} aria-hidden>
                    {l.snapshot.photo ? (
                      // eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP from R2
                      <img src={photoUrl(l.snapshot.photo, 480)} alt="" width={64} height={80} className="aspect-[4/5] w-full bg-ivory object-cover" />
                    ) : (
                      <JewelPlaceholder shape={l.snapshot.shape} line={l.snapshot.line} label="" className="aspect-[4/5]" />
                    )}
                  </Link>
                  <div className="min-w-0 flex-1 text-sm">
                    <Link href={l.snapshot.href} className="font-display text-base leading-snug hover:underline">{l.snapshot.name}</Link>
                    {l.snapshot.variantLabel && <p className="text-xs text-stone">{l.snapshot.variantLabel}</p>}
                    <p className="mt-1 text-stone">
                      {l.quantity} × {formatPKR(price)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => updateBag((b) => removeFromBag(b, l.variantId))}
                    aria-label={`Remove ${label} from your bag`}
                    className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center text-stone hover:text-ink"
                  >
                    <X className="h-4 w-4" strokeWidth={1.5} aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="border-t border-line px-5 py-4">
            {toFree !== null && threshold !== null && threshold > 0 && (
              <div className="mb-4">
                <p className="text-sm text-ink">{toFree === 0 ? "Your order delivers free." : `Add ${formatPKR(toFree)} more for free delivery.`}</p>
                <div className="mt-2 h-1 bg-line" aria-hidden>
                  <div className="h-1 bg-gold transition-[width] duration-500" style={{ width: `${Math.min(100, Math.round((subtotal / threshold) * 100))}%` }} />
                </div>
              </div>
            )}
            <dl className="flex justify-between text-base">
              <dt>Subtotal</dt>
              <dd className="tabular-nums">{formatPKR(subtotal)}</dd>
            </dl>
            <p className="mt-1 text-xs text-stone">Delivery and any discount are worked out at checkout. Cash on delivery across Pakistan.</p>
            <ButtonLink href="/checkout" className="mt-4 w-full">Checkout</ButtonLink>
            <Link href="/bag" className="label mt-2 flex min-h-11 items-center justify-center text-ink underline-offset-4 hover:underline">
              View bag
            </Link>
          </div>
        </>
      )}
    </>
  );
}
