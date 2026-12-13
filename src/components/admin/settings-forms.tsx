"use client";

import { useActionState, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import { saveCodAction, saveDeliveryAction, saveShopAction, saveTemplatesAction, type SettingsFormState } from "@/app/admin/(dashboard)/settings/actions";
import { formatPkMobile } from "@/lib/pakistan";
import {
  ADVANCE_SCORE_OPTIONS,
  COD_LIMITS,
  DELIVERY_LIMITS,
  defaultTemplates,
  fillTemplate,
  SHOP_LIMITS,
  TEMPLATE_FIELDS,
  TEMPLATE_KEYS,
  TEMPLATE_LABELS,
  TEMPLATE_MAX,
  type CodRules,
  type DeliverySettings,
  type ShopInfo,
  type TemplateField,
  type Templates,
} from "@/lib/store-settings";
import { buttonClass, Notice, SelectField, TextArea, TextField } from "./form";

/**
 * The settings forms. Each is submitted by hand (not with `action=`) so React does not reset what
 * was typed when a save is refused. Read-only for staff who may see but not change a section.
 */

type Action = (prev: SettingsFormState, form: FormData) => Promise<SettingsFormState>;

function SettingsForm({
  action,
  version,
  notice,
  readOnly,
  onSave,
  children,
}: {
  action: Action;
  version: string;
  notice?: string;
  readOnly?: string;
  /** Called as the form is sent. */
  onSave?: () => void;
  children: (f: Record<string, string>) => ReactNode;
}) {
  const [state, run, pending] = useActionState<SettingsFormState, FormData>(action, {});
  const [, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    onSave?.();
    startTransition(() => run(data));
  }

  return (
    <form onSubmit={submit} noValidate aria-busy={pending} className="space-y-10">
      <div aria-live="polite">
        {state.error && <Notice tone="error">{state.error}</Notice>}
        {!state.error && notice && <Notice tone="success">{notice}</Notice>}
      </div>
      {readOnly && <p className="border border-line bg-paper px-4 py-3 text-sm text-ink">{readOnly}</p>}
      <input type="hidden" name="version" value={version} />
      {/* A disabled fieldset makes every box read-only at once, and nothing in it is sent. */}
      <fieldset disabled={!!readOnly || pending} className="space-y-10">
        {children(state.fields ?? {})}
      </fieldset>
      {!readOnly && (
        <button type="submit" disabled={pending} className={buttonClass("solid")}>
          {pending ? "Saving…" : "Save"}
        </button>
      )}
    </form>
  );
}

// ─── Shop info ───────────────────────────────────────────────────────────────

export function ShopForm({ shop, version, notice, readOnly }: { shop: ShopInfo; version: string; notice?: string; readOnly?: string }) {
  return (
    <SettingsForm action={saveShopAction} version={version} notice={notice} readOnly={readOnly}>
      {(f) => (
        <>
          <section className="space-y-4" aria-labelledby="contact-heading">
            <h2 id="contact-heading" className="font-display text-2xl">How customers reach you</h2>
            <p className="text-xs text-stone">Shown in the footer and on the contact page. Leave a box empty until it is ready; the shop then points people to Track order.</p>
            <TextField
              label="WhatsApp number"
              name="whatsapp"
              defaultValue={shop.whatsapp ? formatPkMobile(shop.whatsapp) : ""}
              error={f.whatsapp}
              inputMode="tel"
              autoComplete="off"
              maxLength={20}
              hint="The shop's WhatsApp Business number, like 0300 1234567."
            />
            <TextField label="Email" name="email" type="email" defaultValue={shop.email} error={f.email} autoComplete="off" spellCheck={false} maxLength={SHOP_LIMITS.email} />
            <TextField label="Instagram" name="instagram" defaultValue={shop.instagram} error={f.instagram} autoComplete="off" spellCheck={false} maxLength={60} hint="The account name, like zivan.pk." />
            <TextField
              label="When you reply"
              name="hours"
              defaultValue={shop.hours}
              error={f.hours}
              autoComplete="off"
              maxLength={SHOP_LIMITS.hours}
              hint='Finishes the sentence "We reply …", like "from 11 am to 8 pm, Monday to Saturday". Optional.'
            />
          </section>
          <section className="space-y-4" aria-labelledby="returns-heading">
            <h2 id="returns-heading" className="font-display text-2xl">Return address</h2>
            <TextArea
              label="Return address"
              name="returnAddress"
              defaultValue={shop.returnAddress}
              error={f.returnAddress}
              rows={4}
              maxLength={SHOP_LIMITS.address}
              hint="Printed on packing slips, so the courier knows where to bring back a parcel that cannot be delivered."
            />
          </section>
        </>
      )}
    </SettingsForm>
  );
}

// ─── Delivery ────────────────────────────────────────────────────────────────

/** Paisa as the rupees a person types: 25000 -> "250", 150050 -> "1500.50". */
const rupees = (minor: number) => (minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2));

type ZoneRow = { id: string; name: string; cities: string; fee: string; daysMin: string; daysMax: string };

const newId = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");
};

export function DeliveryForm({ delivery, version, notice, readOnly }: { delivery: DeliverySettings; version: string; notice?: string; readOnly?: string }) {
  const [zones, setZones] = useState<ZoneRow[]>(() =>
    delivery.zones.map((z) => ({ id: z.id, name: z.name, cities: z.cities.join("\n"), fee: rupees(z.feeMinor), daysMin: String(z.days.min), daysMax: String(z.days.max) })),
  );
  // Zone errors name rows by position; once rows are added or removed after a save they no longer line up, until the next save.
  const [moved, setMoved] = useState(false);
  const lastAdded = useRef<string | null>(null);

  const add = () => {
    const id = newId();
    lastAdded.current = id;
    setMoved(true);
    setZones((z) => [...z, { id, name: "", cities: "", fee: rupees(delivery.standardFeeMinor), daysMin: String(delivery.standardDays.min), daysMax: String(delivery.standardDays.max) }]);
  };
  const remove = (id: string) => {
    setMoved(true);
    setZones((z) => z.filter((row) => row.id !== id));
  };

  return (
    <SettingsForm action={saveDeliveryAction} version={version} notice={notice} readOnly={readOnly} onSave={() => setMoved(false)}>
      {(f) => (
        <>
          <section className="space-y-4" aria-labelledby="standard-heading">
            <h2 id="standard-heading" className="font-display text-2xl">Everywhere in Pakistan</h2>
            <p className="text-xs text-stone">What delivery costs and takes for any city not in a zone below. Orders already placed keep the fee they were placed with.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label="Delivery fee (Rs)" name="standardFee" defaultValue={rupees(delivery.standardFeeMinor)} error={f.standardFee} inputMode="decimal" autoComplete="off" required />
              <TextField
                label="Free delivery from (Rs)"
                name="freeOver"
                defaultValue={rupees(delivery.freeOverMinor)}
                error={f.freeOver}
                inputMode="decimal"
                autoComplete="off"
                required
                hint="Orders this size or more deliver free, to every city. 0 makes every order free."
              />
            </div>
            <DaysFields prefix="standardDays" legend="Usual working days" min={delivery.standardDays.min} max={delivery.standardDays.max} errorMin={f.standardDaysMin} errorMax={f.standardDaysMax} />
          </section>

          <section className="space-y-4" aria-labelledby="zones-heading">
            <h2 id="zones-heading" className="font-display text-2xl">Delivery zones</h2>
            <p className="text-xs text-stone">
              Cities with their own fee or delivery time, like a lower fee in your own city. Checkout uses the fee for the city the customer types. A city can be in one zone only.
            </p>
            {f.zones && <p className="text-sm text-alert">{f.zones}</p>}
            <input type="hidden" name="zoneCount" value={zones.length} />
            {zones.length === 0 && <p className="border border-dashed border-line px-4 py-6 text-center text-sm text-stone">No zones: every city pays the fee above.</p>}
            <ol className="space-y-4">
              {zones.map((z, i) => {
                const e = (k: string) => (moved ? undefined : f[`zone${i}${k}`]);
                const hasError = ["Name", "Cities", "Fee", "DaysMin", "DaysMax"].some((k) => e(k));
                return (
                  <li key={z.id} className={`border bg-paper p-4 sm:p-5 ${hasError ? "border-alert" : "border-line"}`}>
                    <div className="flex items-center justify-between gap-4">
                      <p className="label text-stone">Zone {i + 1}</p>
                      <button type="button" onClick={() => remove(z.id)} className="flex h-11 w-11 items-center justify-center border border-line text-stone hover:border-ink hover:text-ink" aria-label={`Remove zone ${i + 1}${z.name ? `, ${z.name}` : ""}`}>
                        <Trash2 className="h-4 w-4" strokeWidth={1.5} aria-hidden />
                      </button>
                    </div>
                    <input type="hidden" name={`zone${i}Id`} value={z.id} />
                    <div className="mt-3 grid gap-4 sm:grid-cols-2">
                      <TextField
                        label={`Zone ${i + 1}: name`}
                        name={`zone${i}Name`}
                        defaultValue={z.name}
                        error={e("Name")}
                        maxLength={DELIVERY_LIMITS.zoneName}
                        autoComplete="off"
                        autoFocus={lastAdded.current === z.id}
                        onChange={(event) => {
                          // Kept for the remove button's name ("Remove zone 2, Lahore").
                          const name = event.currentTarget.value;
                          setZones((rows) => rows.map((row) => (row.id === z.id ? { ...row, name } : row)));
                        }}
                        hint="For you only, like Lahore or Big cities."
                      />
                      <TextField label={`Zone ${i + 1}: fee (Rs)`} name={`zone${i}Fee`} defaultValue={z.fee} error={e("Fee")} inputMode="decimal" autoComplete="off" />
                    </div>
                    <TextArea
                      className="mt-4"
                      label={`Zone ${i + 1}: cities`}
                      name={`zone${i}Cities`}
                      defaultValue={z.cities}
                      error={e("Cities")}
                      rows={3}
                      maxLength={DELIVERY_LIMITS.citiesPerZone * (DELIVERY_LIMITS.city + 2)}
                      hint="One per line, or separated by commas. Spelling is matched the way customers type it, so lahore and Lahore are the same."
                    />
                    <DaysFields className="mt-4" prefix={`zone${i}Days`} legend={`Zone ${i + 1}: working days`} min={Number(z.daysMin)} max={Number(z.daysMax)} errorMin={e("DaysMin")} errorMax={e("DaysMax")} />
                  </li>
                );
              })}
            </ol>
            <button type="button" onClick={add} disabled={zones.length >= DELIVERY_LIMITS.zones} className={buttonClass("outline")}>
              <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden /> Add a zone
            </button>
          </section>

          <section className="space-y-4" aria-labelledby="hold-heading">
            <h2 id="hold-heading" className="font-display text-2xl">Checkout</h2>
            <TextField
              label="Hold pieces for (minutes)"
              name="holdMinutes"
              defaultValue={String(delivery.holdMinutes)}
              error={f.holdMinutes}
              inputMode="numeric"
              autoComplete="off"
              className="max-w-xs"
              hint={`While a customer checks out, their pieces are kept for them this long (${DELIVERY_LIMITS.minHold} to ${DELIVERY_LIMITS.maxHold}).`}
            />
          </section>
        </>
      )}
    </SettingsForm>
  );
}

/** "From" and "to" working days, as one labelled group. */
function DaysFields({ prefix, legend, min, max, errorMin, errorMax, className = "" }: { prefix: string; legend: string; min: number; max: number; errorMin?: string; errorMax?: string; className?: string }) {
  return (
    <fieldset className={className}>
      <legend className="mb-1.5 text-sm text-ink">{legend}</legend>
      <div className="grid max-w-sm grid-cols-2 gap-4">
        <TextField label="From" name={`${prefix}Min`} defaultValue={String(min)} error={errorMin} inputMode="numeric" autoComplete="off" />
        <TextField label="To" name={`${prefix}Max`} defaultValue={String(max)} error={errorMax} inputMode="numeric" autoComplete="off" />
      </div>
    </fieldset>
  );
}

// ─── Cash on delivery rules ──────────────────────────────────────────────────

/** Rupees for a box where 0 means off: shown empty. */
const offOrRupees = (minor: number) => (minor === 0 ? "" : rupees(minor));

export function CodForm({ cod, version, notice, readOnly }: { cod: CodRules; version: string; notice?: string; readOnly?: string }) {
  return (
    <SettingsForm action={saveCodAction} version={version} notice={notice} readOnly={readOnly}>
      {(f) => (
        <>
          <section className="space-y-4" aria-labelledby="advance-heading">
            <h2 id="advance-heading" className="font-display text-2xl">Advance delivery fee</h2>
            <p className="text-xs text-stone">
              Some orders pay a small amount first, by bank transfer or wallet, before the parcel is sent. It comes off the cash the rider collects, so the customer pays the same in total. Staff confirm
              the order once the advance arrives, or waive it.
            </p>
            <TextField
              label="Advance (Rs)"
              name="advanceFee"
              defaultValue={offOrRupees(cod.advanceFeeMinor)}
              error={f.advanceFee}
              inputMode="decimal"
              autoComplete="off"
              className="max-w-xs"
              hint="Leave empty to never ask for an advance."
            />
            <SelectField
              label="Ask for it on"
              name="advanceFromScore"
              defaultValue={String(cod.advanceFromScore)}
              error={f.advanceFromScore}
              options={ADVANCE_SCORE_OPTIONS.map((o) => ({ value: String(o.value), label: o.label }))}
              className="max-w-sm"
              hint="Each order gets a risk score from the number's past refusals and cancellations, repeat orders, the address and the order's size."
            />
            <TextField
              label="And on Silver orders from (Rs)"
              name="advanceSilverFrom"
              defaultValue={offOrRupees(cod.advanceSilverFromMinor)}
              error={f.advanceSilverFrom}
              inputMode="decimal"
              autoComplete="off"
              className="max-w-xs"
              hint="Silver pieces worth this much or more in one order. Leave empty for never."
            />
            <TextArea
              label="How to pay the advance"
              name="advanceInstructions"
              defaultValue={cod.advanceInstructions}
              error={f.advanceInstructions}
              rows={4}
              maxLength={COD_LIMITS.instructions}
              hint="Shown to the customer on their order page: account title, bank and IBAN, or a JazzCash or Easypaisa number. Leave empty and they are asked to message you for the details."
            />
          </section>
          <section className="space-y-4" aria-labelledby="limit-heading">
            <h2 id="limit-heading" className="font-display text-2xl">Order limit</h2>
            <TextField
              label="Largest cash-on-delivery order (Rs)"
              name="maxCodOrder"
              defaultValue={offOrRupees(cod.maxCodOrderMinor)}
              error={f.maxCodOrder}
              inputMode="decimal"
              autoComplete="off"
              className="max-w-xs"
              hint="Bigger orders are asked to message you on WhatsApp instead. Leave empty for no limit."
            />
          </section>
        </>
      )}
    </SettingsForm>
  );
}

// ─── WhatsApp templates ──────────────────────────────────────────────────────

/** Made-up values for the preview under each message. */
const SAMPLE: Record<TemplateField, string> = {
  name: "Ayesha",
  order: "ZV-10042",
  total: "Rs 4,450",
  items: "Zara Hoops × 1, Noor Ring (Size 7) × 1",
  city: "Lahore",
  courier: "PostEx",
  tracking: "PX123456789",
  order_link: "https://zivan.pk/order/…",
  exchange_days: "7",
};

export function TemplatesForm({ templates, version, notice }: { templates: Templates; version: string; notice?: string }) {
  const [text, setText] = useState(templates);
  return (
    <SettingsForm action={saveTemplatesAction} version={version} notice={notice}>
      {(f) => (
        <>
          <details className="border border-line bg-paper p-4 text-sm">
            <summary className="flex min-h-11 cursor-pointer items-center text-ink">Words you can use</summary>
            <p className="mt-2 text-xs text-stone">Type these with their curly brackets. The order page fills them in for each customer.</p>
            <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
              {Object.entries(TEMPLATE_FIELDS).map(([k, v]) => (
                <div key={k} className="contents">
                  <dt><code className="text-ink">{`{${k}}`}</code></dt>
                  <dd className="text-stone">{v}</dd>
                </div>
              ))}
            </dl>
          </details>
          {TEMPLATE_KEYS.map((k) => (
            <section key={k} className="space-y-3" aria-labelledby={`t-${k}`}>
              <div>
                <h2 id={`t-${k}`} className="font-display text-2xl">{TEMPLATE_LABELS[k].title}</h2>
                <p className="text-xs text-stone">{TEMPLATE_LABELS[k].when}</p>
              </div>
              <TextArea
                label={`${TEMPLATE_LABELS[k].title}: message`}
                name={k}
                value={text[k]}
                onChange={(e) => {
                  const value = e.currentTarget.value;
                  setText((t) => ({ ...t, [k]: value }));
                }}
                error={f[k]}
                rows={5}
                maxLength={TEMPLATE_MAX}
              />
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                <p className="text-xs text-stone">{text[k].length} of {TEMPLATE_MAX} characters</p>
                {text[k] !== defaultTemplates[k] && (
                  <button type="button" onClick={() => setText((t) => ({ ...t, [k]: defaultTemplates[k] }))} className="inline-flex min-h-11 items-center text-sm text-ink underline underline-offset-4">
                    Put back the suggested words
                  </button>
                )}
              </div>
              <div className="border-l-2 border-gold bg-ivory px-4 py-3">
                <p className="label text-stone">Preview</p>
                <p className="mt-1 whitespace-pre-line text-sm text-ink">{fillTemplate(text[k], SAMPLE)}</p>
              </div>
            </section>
          ))}
        </>
      )}
    </SettingsForm>
  );
}
