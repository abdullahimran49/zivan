"use client";

import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import { Lock } from "lucide-react";
import { track } from "@/components/analytics/track";
import { applyCode, placeOrder, setCheckoutReminder, startCheckout, type BagQuote, type CheckoutState } from "@/app/(shop)/checkout/actions";
import { useBag, useBagReady, useCartId } from "@/components/bag/bag-store";
import { ButtonLink } from "@/components/ui/button-link";
import { discountedTotals, DISCOUNT_LIMITS, type ShopperDiscount } from "@/lib/discounts";
import { formatPKR } from "@/lib/money";
import { CityCombobox } from "@/components/ui/city-combobox";
import { normaliseCity } from "@/lib/pakistan";
import { daysFor, daysText, deliveryFeeFor } from "@/lib/store-settings";

type Quote = BagQuote & { expiresAt: string | null; short: string[] };
type SavedDetails = { email: string; name: string; phone: string; line1: string; area: string; city: string };

const initial: CheckoutState = {};

/** Guest checkout, cash on delivery. Holds stock on arrival and re-checks it when the order is placed. */
/** `reminders`: the shop can send WhatsApp messages, so the "remind me" box is offered. */
export function CheckoutView({ reminders = false }: { reminders?: boolean }) {
  const bag = useBag();
  const ready = useBagReady();
  const cartId = useCartId();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [loading, startLoading] = useTransition();
  const [state, action, placing] = useActionState(placeOrder, initial);
  const [, startPlacing] = useTransition();
  const [giftWrap, setGiftWrap] = useState(false);
  const [remind, setRemind] = useState(false);
  const [reminderSaved, setReminderSaved] = useState(false);
  const [contact, setContact] = useState({ name: "", phone: "" });
  // The city sets the delivery fee (its zone), so the total follows what is typed. The server works it out again.
  const [city, setCity] = useState("");
  const linesKey = JSON.stringify(bag.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })));
  const [refreshes, setRefreshes] = useState(0);
  // The discount code the shopper applied, checked by the server for this bag (and again when the order is placed).
  const [code, setCode] = useState<{ text: string; discount: ShopperDiscount | null; error: string | null }>({ text: "", discount: null, error: null });
  const [checkingCode, startCheckingCode] = useTransition();
  const phoneRef = useRef("");
  const formRef = useRef<HTMLFormElement>(null);
  // A signed-in shopper's saved details fill the empty boxes (never what was already typed).
  const [saved, setSaved] = useState<SavedDetails | null | undefined>(undefined);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/account/checkout", { cache: "no-store", signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { signedIn?: boolean; details?: SavedDetails } | null) => {
        const details = d?.signedIn && d.details ? d.details : null;
        setSaved(details);
        // The fee follows the city: use the saved one unless a city was already typed.
        if (details?.city) setCity((typed) => typed || details.city);
        // The reminder box works from these, and filling a box in code does not count as typing in it.
        if (details) setContact((c) => ({ name: c.name || details.name, phone: c.phone || details.phone }));
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  const filled = useRef(false);
  const formShown = Boolean(quote) && bag.lines.length > 0;
  useEffect(() => {
    const form = formRef.current;
    if (!saved || !form || filled.current || state.values) return;
    filled.current = true;
    for (const key of ["name", "phone", "line1", "area", "city"] as const) {
      const box = form.elements.namedItem(key);
      if (box instanceof HTMLInputElement && !box.value && saved[key]) box.value = saved[key];
    }
    if (saved.phone && !phoneRef.current) phoneRef.current = saved.phone;
  }, [saved, formShown, state.values]);

  const checkCode = (text: string) =>
    startCheckingCode(async () => {
      const res = await applyCode(cartId(), JSON.parse(linesKey), text, phoneRef.current);
      setCode(res.discount ? { text: res.discount.code ?? text, discount: res.discount, error: null } : { text, discount: null, error: res.error });
    });

  // A code covers pieces of this bag: when the bag changes, check it again.
  const appliedCode = code.discount?.code ?? null;
  const checkedFor = useRef(linesKey);
  useEffect(() => {
    if (!appliedCode || checkedFor.current === linesKey) return;
    checkedFor.current = linesKey;
    checkCode(appliedCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the bag changes, not when the code does
  }, [linesKey]);

  // The order was refused because of the code (used up, first orders only...): drop it so the totals show what will be paid.
  // Done while rendering (once per result), as React recommends for state that follows other state.
  const errorRef = useRef<HTMLDivElement>(null);
  // After a refused order: a field to fix gets the focus (it shows its own message); anything else
  // brings the message by the button into view.
  useEffect(() => {
    if (!state.error) return;
    const form = formRef.current;
    const invalid = state.fields && form?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (invalid) invalid.focus();
    else errorRef.current?.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [state]);
  const [seenState, setSeenState] = useState(state);
  if (seenState !== state) {
    setSeenState(state);
    if (state.codeError) setCode((c) => ({ text: c.text, discount: null, error: state.error ?? null }));
  }

  // Hold stock when checkout opens, whenever the bag changes, when the hold runs out, and after
  // every failed order where the bag changed on the server (each failure is a new `state` object).
  const recheck = state.bagChanged ? state : null;
  useEffect(() => {
    if (!ready) return;
    startLoading(async () => setQuote(await startCheckout(cartId(), JSON.parse(linesKey))));
  }, [ready, linesKey, cartId, refreshes, recheck]);

  // One checkout_started per visit to this page, once there is something to check out.
  // The reminder box: saved (debounced) while ticked with a mobile that looks complete, forgotten when unticked.
  const reminderOn = useRef(false);
  useEffect(() => {
    if (!reminders || !ready) return;
    // Unticked: tell the server only if it was on (so nothing kept is left behind), never on every keystroke.
    if (!remind && !reminderOn.current) return;
    const timer = window.setTimeout(() => {
      const looksComplete = contact.phone.replace(/\D/g, "").length >= 10;
      if (remind && !looksComplete) return setReminderSaved(false);
      reminderOn.current = remind;
      void setCheckoutReminder(cartId(), remind, contact.phone, contact.name, JSON.parse(linesKey))
        .then((r) => setReminderSaved(r.saved))
        .catch(() => setReminderSaved(false));
    }, 700);
    return () => window.clearTimeout(timer);
  }, [reminders, ready, remind, contact, linesKey, cartId]);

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
  const totals = quote
    ? discountedTotals(quote.lines, deliveryFeeFor(quote.subtotalMinor, city, quote.delivery), code.discount ? [...quote.discounts, code.discount] : quote.discounts)
    : null;
  const totalMinor = totals?.totalMinor ?? 0;

  return (
    <div className="lg:grid lg:grid-cols-[1fr_400px] lg:gap-16">
      {/* Submitted by hand, not with action=, and never re-keyed: React resets an action= form when
          the action finishes, and on a slow connection that lands after the shopper has started
          correcting a field, putting back what they had just changed. Without the reset the boxes
          simply keep what was typed. */}
      <form
        ref={formRef}
        onSubmit={(e) => {
          e.preventDefault();
          if (placing) return;
          const data = new FormData(e.currentTarget);
          startPlacing(() => action(data));
        }}
        noValidate aria-describedby={state.error ? "checkout-error" : undefined} className="space-y-10">
        <fieldset className="space-y-5">
          <legend className="font-display text-2xl text-ink">Delivery details</legend>
          {saved ? (
            <p className="text-sm text-stone">Signed in as <span className="break-all text-ink">{saved.email}</span>. This order will be in your account.</p>
          ) : saved === null ? (
            <p className="text-sm text-stone">
              Have an account? <Link href="/account/sign-in?next=/checkout" className="text-ink underline underline-offset-4">Sign in</Link> to fill this in and keep the order in it.
            </p>
          ) : null}
          <Field name="name" label="Full name" autoComplete="name" state={state} onChange={(e) => { const name = e.currentTarget.value; setContact((c) => ({ ...c, name })); }} />
          <Field
            name="phone"
            label="Mobile number"
            hint="We confirm your order on this number. Example: 0300 1234567"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            state={state}
            onChange={(e) => {
              phoneRef.current = e.currentTarget.value;
              const phone = e.currentTarget.value;
              setContact((c) => ({ ...c, phone }));
            }}
          />
          {reminders && (
            <div>
              <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm text-ink">
                <input type="checkbox" checked={remind} onChange={(e) => setRemind(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-ink" />
                <span>
                  Remind me on WhatsApp if I don&apos;t finish
                  <span className="block text-xs text-stone">One message, about an hour later, with a link back to this bag. Nothing else.</span>
                </span>
              </label>
              <p role="status" className="text-xs text-stone">{remind && reminderSaved ? "Saved: we will message you once if you leave without ordering." : ""}</p>
            </div>
          )}
          <Field name="line1" label="House number and street" autoComplete="address-line1" state={state} />
          <Field name="area" label="Area or sector (optional)" autoComplete="address-line2" state={state} />
          <Field name="city" label="City or town" hint="Tap to see every city, or type to find yours." autoComplete="address-level2" state={state} onCity={setCity} />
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
        {/* A code that does not fit the bag (its message shows by the code) is left off, so the order matches the total shown. */}
        <input type="hidden" name="code" value={appliedCode && !totals?.codeProblem ? appliedCode : ""} />

        <div>
          {/* Shown by the button the shopper just pressed, not at the top of a long form where a phone
              would never show it (cash on delivery switched off, a sold-out piece, too many orders). */}
          {state.error && (
            <div id="checkout-error" ref={errorRef} role="alert" tabIndex={-1} className="mb-4 border border-alert px-4 py-3 text-sm text-alert focus:outline-none">
              {state.error}
            </div>
          )}
          <button
            type="submit"
            disabled={blocked || placing || loading || checkingCode}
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

      <Summary
        quote={quote}
        bagLines={bag.lines.length}
        city={city}
        totals={totals}
        codeField={
          <CodeField
            code={code}
            checking={checkingCode}
            onApply={checkCode}
            onRemove={() => setCode({ text: "", discount: null, error: null })}
            problem={totals?.codeProblem ?? null}
            outdone={totals?.codeOutdone ?? false}
            appliedName={totals?.applied?.discount.name ?? null}
          />
        }
      />
    </div>
  );
}

type Totals = ReturnType<typeof discountedTotals>;

/** The discount code box. Not a form of its own (it sits beside the order form): Enter applies. */
function CodeField(props: {
  code: { text: string; discount: ShopperDiscount | null; error: string | null };
  checking: boolean;
  onApply: (text: string) => void;
  onRemove: () => void;
  problem: string | null;
  outdone: boolean;
  appliedName: string | null;
}) {
  const { code, checking, onApply, onRemove, problem, outdone, appliedName } = props;
  const id = useId();
  const [text, setText] = useState(code.text);
  const message = code.error ?? (code.discount ? problem : null);
  if (code.discount) {
    return (
      <div className="mt-5">
        <div className="flex items-center justify-between gap-3 border border-line bg-paper px-4 py-3 text-sm">
          <p className="min-w-0 text-ink">
            Code <span className="font-medium">{code.discount.code}</span>
            <span className="text-stone"> · {code.discount.name}</span>
          </p>
          <button type="button" onClick={() => { setText(""); onRemove(); }} className="min-h-11 shrink-0 px-2 text-xs text-stone underline underline-offset-4 hover:text-ink">
            Remove<span className="sr-only"> code {code.discount.code}</span>
          </button>
        </div>
        <p aria-live="polite" className={`mt-2 text-xs ${message ? "text-alert" : "text-stone"}`}>
          {message ?? (outdone ? `${appliedName} saves you more, so it is used instead of your code.` : checking ? "Checking your code…" : "")}
        </p>
      </div>
    );
  }
  const apply = () => {
    if (!checking && text.trim()) onApply(text);
  };
  return (
    <div className="mt-5">
      <label htmlFor={id} className="mb-2 block text-sm text-ink">Discount code</label>
      <div className="flex gap-2">
        <input
          id={id}
          value={text}
          onChange={(e) => setText(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              apply();
            }
          }}
          maxLength={DISCOUNT_LIMITS.code + 4}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={code.error ? true : undefined}
          aria-describedby={code.error ? `${id}-error` : undefined}
          className={`min-h-12 w-full min-w-0 border bg-paper px-4 text-base uppercase text-ink focus:border-ink focus:outline-none ${code.error ? "border-alert" : "border-line"}`}
        />
        <button
          type="button"
          onClick={apply}
          disabled={checking}
          className="label min-h-12 shrink-0 border border-ink px-5 text-ink transition-colors hover:bg-ink hover:text-paper disabled:cursor-not-allowed disabled:border-line disabled:text-stone"
        >
          {checking ? "Checking…" : "Apply"}
        </button>
      </div>
      <p id={`${id}-error`} aria-live="polite" className="mt-2 text-xs text-alert">{code.error ?? ""}</p>
    </div>
  );
}

function Summary({ quote, bagLines, city, totals, codeField }: { quote: Quote | null; bagLines: number; city: string; totals: Totals | null; codeField: React.ReactNode }) {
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
        {quote && codeField}
        {quote && totals && (
          <dl className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-stone">Subtotal</dt>
              <dd className="text-ink">{formatPKR(totals.subtotalMinor)}</dd>
            </div>
            {totals.discountMinor > 0 && totals.applied && (
              <div className="flex justify-between gap-4">
                <dt className="text-stone">{totals.applied.discount.name}</dt>
                <dd className="shrink-0 text-ink">−{formatPKR(totals.discountMinor)}</dd>
              </div>
            )}
            <div className="flex justify-between gap-4">
              <dt className="text-stone">
                Delivery{place ? ` to ${place}` : ""}
                {totals.applied && totals.applied.shippingOffMinor > 0 && ` (${totals.applied.discount.name})`}
              </dt>
              <dd className="shrink-0 text-ink">{totals.shippingMinor === 0 ? "Free" : formatPKR(totals.shippingMinor)}</dd>
            </div>
            <div className="flex justify-between border-t border-line pt-3 text-base">
              <dt className="text-ink">Total to pay on delivery</dt>
              <dd className="text-ink">{formatPKR(totals.totalMinor)}</dd>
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
  /** A city box: shows the list of cities and reports what is picked or typed. */
  onCity?: (value: string) => void;
} & Pick<React.InputHTMLAttributes<HTMLInputElement>, "type" | "inputMode" | "autoComplete" | "onChange">;

function Field({ name, label, hint, state, multiline, onCity, ...input }: FieldProps) {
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
      ) : onCity ? (
        <CityCombobox {...common} autoComplete={input.autoComplete} maxLength={60} onValue={onCity} className={`${common.className} min-h-12`} />
      ) : (
        <input {...common} {...input} type={input.type ?? "text"} className={`${common.className} min-h-12`} />
      )}
      {hint && <p id={`${id}-hint`} className="mt-1.5 text-xs text-stone">{hint}</p>}
      {error && <p id={`${id}-error`} className="mt-1.5 text-sm text-alert">{error}</p>}
    </div>
  );
}
