"use client";

import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import { Lock } from "lucide-react";
import { track } from "@/components/analytics/track";
import { placeOrder, startCheckout, type BagQuote, type CheckoutState } from "@/app/(shop)/checkout/actions";
import { useBag, useBagReady, useCartId } from "@/components/bag/bag-store";
import { ButtonLink } from "@/components/ui/button-link";
import { formatPKR } from "@/lib/money";
import { cities, normaliseCity } from "@/lib/pakistan";
import { daysFor, daysText, deliveryFeeFor } from "@/lib/store-settings";

type Quote = BagQuote & { expiresAt: string | null; short: string[] };

const initial: CheckoutState = {};

/** Guest checkout, cash on delivery. Holds stock on arrival and re-checks it when the order is placed. */
export function CheckoutView() {
  const bag = useBag();
  const ready = useBagReady();
  const cartId = useCartId();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [loading, startLoading] = useTransition();
  const [state, action, placing] = useActionState(placeOrder, initial);
  const [, startPlacing] = useTransition();
  const [giftWrap, setGiftWrap] = useState(false);
  // The city sets the delivery fee (its zone), so the total follows what is typed. The server works it out again.
  const [city, setCity] = useState("");
  const linesKey = JSON.stringify(bag.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })));
  const [refreshes, setRefreshes] = useState(0);

  // Hold stock when checkout opens, whenever the bag changes, when the hold runs out, and after
  // every failed order where the bag changed on the server (each failure is a new `state` object).
  const recheck = state.bagChanged ? state : null;
  useEffect(() => {
    if (!ready) return;
    startLoading(async () => setQuote(await startCheckout(cartId(), JSON.parse(linesKey))));
  }, [ready, linesKey, cartId, refreshes, recheck]);

  // One checkout_started per visit to this page, once there is something to check out.
  const started = useRef(false);
  const hasLines = bag.lines.length > 0;
  useEffect(() => {
    if (!ready || !hasLines || started.current) return;
    started.current = true;
    track("checkout_started");
  }, [ready, hasLines]);

  useEffect(() => {
    if (!quote?.expiresAt) return;
    const ms = new Date(quote.expiresAt).getTime() - Date.now();
    const timer = window.setTimeout(() => setRefreshes((n) => n + 1), Math.max(ms, 0) + 500);
    return () => window.clearTimeout(timer);
  }, [quote?.expiresAt]);

  if (!ready || (!quote && loading)) return <p className="py-16 text-center text-sm text-stone">Preparing your checkout…</p>;

  if (bag.lines.length === 0) {
    return (
      <div className="py-16 text-center">
        <p className="font-display text-2xl text-ink">Your bag is empty</p>
        <ButtonLink href="/" className="mt-8">Continue shopping</ButtonLink>
      </div>
    );
  }

  const blocked = !quote || quote.lines.length !== bag.lines.length || quote.short.length > 0;
  const shippingMinor = quote ? deliveryFeeFor(quote.subtotalMinor, city, quote.delivery) : 0;
  const totalMinor = quote ? quote.subtotalMinor + shippingMinor : 0;

  return (
    <div className="lg:grid lg:grid-cols-[1fr_400px] lg:gap-16">
      {/* Submitted by hand, not with action=, and never re-keyed: React resets an action= form when
          the action finishes, and on a slow connection that lands after the shopper has started
          correcting a field, putting back what they had just changed. Without the reset the boxes
          simply keep what was typed. */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (placing) return;
          const data = new FormData(e.currentTarget);
          startPlacing(() => action(data));
        }}
        noValidate aria-describedby={state.error ? "checkout-error" : undefined} className="space-y-10">
        {state.error && (
          <div id="checkout-error" role="alert" className="border border-alert px-4 py-3 text-sm text-alert">
            {state.error}
          </div>
        )}

        <fieldset className="space-y-5">
          <legend className="font-display text-2xl text-ink">Delivery details</legend>
          <Field name="name" label="Full name" autoComplete="name" state={state} />
          <Field
            name="phone"
            label="Mobile number"
            hint="We confirm your order on this number. Example: 0300 1234567"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            state={state}
          />
          <Field name="line1" label="House number and street" autoComplete="address-line1" state={state} />
          <Field name="area" label="Area or sector (optional)" autoComplete="address-line2" state={state} />
          <Field name="city" label="City or town" autoComplete="address-level2" list="pk-cities" state={state} onChange={(e) => setCity(e.currentTarget.value)} />
          <datalist id="pk-cities">
            {cities.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <Field name="note" label="Delivery note (optional)" hint="Landmark, best time to call, anything the rider should know" state={state} multiline />
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="font-display text-2xl text-ink">Gifting</legend>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink">
            <input type="checkbox" name="giftWrap" checked={giftWrap} onChange={(e) => setGiftWrap(e.target.checked)} className="h-5 w-5 accent-ink" />
            Gift wrap with a handwritten note (free)
          </label>
          {giftWrap && <Field name="giftNote" label="Your note" hint="Up to 200 characters." state={state} multiline />}
        </fieldset>

        <fieldset>
          <legend className="font-display text-2xl text-ink">Payment</legend>
          <div className="mt-4 border border-ink px-4 py-4">
            <p className="text-sm font-medium text-ink">Cash on delivery</p>
            <p className="mt-1 text-xs text-stone">Pay the rider in cash when your parcel arrives. We call or message to confirm first.</p>
          </div>
        </fieldset>

        {/* Hidden from people; bots that fill every field give themselves away. */}
        <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label>
            Website
            <input type="text" name="website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>
        <input type="hidden" name="cartId" value={cartId()} />
        <input type="hidden" name="lines" value={linesKey} />
        <input type="hidden" name="expectedTotalMinor" value={quote ? totalMinor : ""} />

        <div>
          <button
            type="submit"
            disabled={blocked || placing || loading}
            className="label flex min-h-13 w-full items-center justify-center gap-2 bg-ink px-8 text-paper transition-colors hover:bg-ink-soft disabled:cursor-not-allowed disabled:bg-mist disabled:text-stone"
          >
            <Lock className="h-4 w-4" strokeWidth={1.5} aria-hidden />
            {placing ? "Placing your order…" : quote ? `Place order, ${formatPKR(totalMinor)}` : "Place order"}
          </button>
          <p className="mt-3 text-center text-xs text-stone">
            By placing your order you agree to our <Link href="/terms" className="underline underline-offset-4">terms</Link> and{" "}
            <Link href="/returns" className="underline underline-offset-4">exchange policy</Link>.
          </p>
        </div>
      </form>

      <Summary quote={quote} bagLines={bag.lines.length} city={city} shippingMinor={shippingMinor} totalMinor={totalMinor} />
    </div>
  );
}

function Summary({ quote, bagLines, city, shippingMinor, totalMinor }: { quote: Quote | null; bagLines: number; city: string; shippingMinor: number; totalMinor: number }) {
  const shortSet = new Set(quote?.short ?? []);
  const place = city.trim().length >= 2 ? normaliseCity(city) : null;
  const missing = quote ? bagLines - quote.lines.length : 0;
  return (
    <aside aria-label="Order summary" className="mt-12 lg:mt-0">
      <div className="bg-ivory p-6 lg:sticky lg:top-28">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-2xl text-ink">Your order</h2>
          <Link href="/bag" className="text-xs text-stone underline underline-offset-4 hover:text-ink">Edit bag</Link>
        </div>
        {(missing > 0 || shortSet.size > 0) && (
          <p role="alert" className="mt-4 text-sm text-alert">
            Some pieces sold out or have fewer left than you chose. <Link href="/bag" className="underline underline-offset-4">Update your bag</Link> to continue.
          </p>
        )}
        <ul className="mt-5 divide-y divide-line border-y border-line">
          {quote?.lines.map((l) => (
            <li key={l.variantId} className="flex justify-between gap-4 py-3 text-sm">
              <div className="min-w-0">
                <p className="text-ink">{l.name}</p>
                <p className="text-xs text-stone">
                  {[l.variantLabel, `Qty ${l.quantity}`].filter(Boolean).join(" · ")}
                  {shortSet.has(l.variantId) && <span className="text-alert"> · only {l.available} left</span>}
                </p>
              </div>
              <p className="shrink-0 text-ink">{formatPKR(l.priceMinor * l.quantity)}</p>
            </li>
          ))}
        </ul>
        {quote && (
          <dl className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-stone">Subtotal</dt>
              <dd className="text-ink">{formatPKR(quote.subtotalMinor)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-stone">Delivery{place ? ` to ${place}` : ""}</dt>
              <dd className="text-ink">{shippingMinor === 0 ? "Free" : formatPKR(shippingMinor)}</dd>
            </div>
            <div className="flex justify-between border-t border-line pt-3 text-base">
              <dt className="text-ink">Total to pay on delivery</dt>
              <dd className="text-ink">{formatPKR(totalMinor)}</dd>
            </div>
          </dl>
        )}
        {quote && (
          <p aria-live="polite" className="mt-3 text-xs text-stone">
            {place ? `Usually ${daysText(daysFor(place, quote.delivery))} working days to ${place}.` : `Usually ${daysText(quote.delivery.standardDays)} working days.`}
          </p>
        )}
        {quote?.expiresAt && shortSet.size === 0 && missing === 0 && (
          <p className="mt-4 text-xs text-stone">We are holding these pieces for you for the next few minutes while you check out.</p>
        )}
      </div>
    </aside>
  );
}

type FieldProps = {
  name: "name" | "phone" | "city" | "line1" | "area" | "note" | "giftNote";
  label: string;
  hint?: string;
  state: CheckoutState;
  multiline?: boolean;
} & Pick<React.InputHTMLAttributes<HTMLInputElement>, "type" | "inputMode" | "autoComplete" | "list" | "onChange">;

function Field({ name, label, hint, state, multiline, ...input }: FieldProps) {
  const id = useId();
  const error = state.fields?.[name as keyof NonNullable<CheckoutState["fields"]>];
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  const required = !label.includes("(optional)") && name !== "note" && name !== "giftNote";
  const common = {
    id,
    name,
    defaultValue: state.values?.[name] ?? "",
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy,
    required,
    className: `w-full border bg-paper px-4 text-base text-ink placeholder:text-stone focus:border-ink focus:outline-none ${error ? "border-alert" : "border-line"}`,
  };
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm text-ink">{label}</label>
      {multiline ? (
        <textarea {...common} rows={3} maxLength={name === "giftNote" ? 200 : 300} className={`${common.className} py-3`} />
      ) : (
        <input {...common} {...input} type={input.type ?? "text"} className={`${common.className} min-h-12`} />
      )}
      {hint && <p id={`${id}-hint`} className="mt-1.5 text-xs text-stone">{hint}</p>}
      {error && <p id={`${id}-error`} className="mt-1.5 text-sm text-alert">{error}</p>}
    </div>
  );
}
