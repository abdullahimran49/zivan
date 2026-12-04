"use client";

import { useActionState, useState } from "react";
import { requestExchangeAction, type ExchangeFormState } from "@/app/(shop)/order/[token]/exchange/actions";
import { reasonCodes, reasonLabels, type ReasonCode } from "@/lib/exchanges/rules";

type Item = { id: string; name: string; variantLabel: string | null; available: number; price: string };

const input = "w-full border bg-paper px-4 text-base text-ink placeholder:text-stone focus:border-ink focus:outline-none";

/** The customer's exchange or refund request. Works without JavaScript too (all fields are in the form). */
export function ExchangeForm({ token, items, fee }: { token: string; items: Item[]; fee: string }) {
  const [state, action, pending] = useActionState<ExchangeFormState, FormData>(requestExchangeAction.bind(null, token), {});
  const [kind, setKind] = useState(state.values?.kind === "refund" ? "refund" : "exchange");
  const v = state.values ?? {};
  const err = state.errors ?? {};

  return (
    <form action={action} noValidate aria-describedby={state.error ? "exchange-error" : undefined} className="mt-8 space-y-10">
      {state.error && (
        <p id="exchange-error" role="alert" className="border border-alert px-4 py-3 text-sm text-alert">
          {state.error}
        </p>
      )}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />

      <fieldset aria-describedby={err.items ? "items-error" : undefined}>
        <legend className="font-display text-2xl text-ink">Which pieces?</legend>
        {err.items && <p id="items-error" className="mt-2 text-sm text-alert">{err.items}</p>}
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {items.map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-4 py-4">
              <label htmlFor={`qty-${i.id}`} className="min-w-0 text-sm text-ink">
                {i.name}
                <span className="block text-xs text-stone">{[i.variantLabel, i.price].filter(Boolean).join(" · ")}</span>
              </label>
              {i.available > 0 ? (
                <select id={`qty-${i.id}`} name={`qty:${i.id}`} defaultValue={v[`qty:${i.id}`] ?? (items.length === 1 ? "1" : "0")} className="min-h-12 w-24 shrink-0 border border-line bg-paper px-3 text-base text-ink focus:border-ink focus:outline-none">
                  {Array.from({ length: i.available + 1 }, (_, n) => (
                    <option key={n} value={n}>{n === 0 ? "None" : n}</option>
                  ))}
                </select>
              ) : (
                <span className="text-xs text-stone">Already in a request</span>
              )}
            </li>
          ))}
        </ul>
      </fieldset>

      <fieldset aria-describedby={err.reasonCode ? "reason-code-error" : undefined}>
        <legend className="font-display text-2xl text-ink">What happened?</legend>
        {err.reasonCode && <p id="reason-code-error" className="mt-2 text-sm text-alert">{err.reasonCode}</p>}
        <div className="mt-4 space-y-1">
          {reasonCodes.map((code: ReasonCode) => (
            <label key={code} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink">
              <input type="radio" name="reasonCode" value={code} defaultChecked={v.reasonCode === code} required className="h-5 w-5 accent-ink" />
              {reasonLabels[code]}
            </label>
          ))}
        </div>
        <label htmlFor="reason" className="mb-2 mt-6 block text-sm text-ink">Tell us more (needed if it is faulty, wrong or something else)</label>
        <textarea id="reason" name="reason" rows={3} maxLength={500} defaultValue={v.reason ?? ""} aria-invalid={err.reason ? true : undefined} aria-describedby={err.reason ? "reason-error" : undefined} className={`${input} py-3 ${err.reason ? "border-alert" : "border-line"}`} />
        {err.reason && <p id="reason-error" className="mt-1.5 text-sm text-alert">{err.reason}</p>}
      </fieldset>

      <fieldset>
        <legend className="font-display text-2xl text-ink">What would you like?</legend>
        <div className="mt-4 space-y-1">
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink">
            <input type="radio" name="kind" value="exchange" checked={kind === "exchange"} onChange={() => setKind("exchange")} className="h-5 w-5 accent-ink" />
            Another size or piece
          </label>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink">
            <input type="radio" name="kind" value="refund" checked={kind === "refund"} onChange={() => setKind("refund")} className="h-5 w-5 accent-ink" />
            My money back
          </label>
        </div>
        {kind === "exchange" && (
          <div className="mt-6">
            <label htmlFor="wanted" className="mb-2 block text-sm text-ink">Which size or piece instead?</label>
            <input id="wanted" name="wanted" type="text" maxLength={200} defaultValue={v.wanted ?? ""} placeholder="For example: the same ring in size 8" aria-invalid={err.wanted ? true : undefined} aria-describedby={err.wanted ? "wanted-error" : undefined} className={`${input} min-h-12 ${err.wanted ? "border-alert" : "border-line"}`} />
            {err.wanted && <p id="wanted-error" className="mt-1.5 text-sm text-alert">{err.wanted}</p>}
          </div>
        )}
      </fieldset>

      <div className="border-t border-line pt-6 text-sm leading-relaxed text-stone">
        <p>Pieces must be unworn, in their box. A courier collects them from your address.</p>
        <p className="mt-2">
          If the piece arrived faulty or was the wrong one, we pay all delivery. Otherwise a {fee} delivery fee is {kind === "refund" ? "taken from your refund" : "added to your exchange"}.
          {kind === "refund" ? " Refunds are sent by bank transfer or mobile wallet; we will ask for your details on WhatsApp." : " If your new piece costs more, pay the difference in cash on delivery; if it costs less, we refund it."}
        </p>
      </div>

      <button type="submit" disabled={pending} className="label flex min-h-13 w-full items-center justify-center bg-ink px-8 text-paper transition-colors hover:bg-ink-soft disabled:cursor-not-allowed disabled:bg-mist disabled:text-stone">
        {pending ? "Sending…" : "Send request"}
      </button>
    </form>
  );
}
