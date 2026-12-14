"use client";

import { useActionState } from "react";
import { claimOrderAction, type ClaimState } from "@/app/(shop)/account/actions";

const input = "min-h-12 w-full border bg-paper px-4 text-base text-ink placeholder:text-stone focus:border-ink focus:outline-none";

export function ClaimOrderForm() {
  const [state, action, pending] = useActionState<ClaimState, FormData>(claimOrderAction, {});
  return (
    <form action={action} className="mt-4 space-y-4" noValidate>
      <p className="text-xs leading-relaxed text-stone">Use the order number from your confirmation and the mobile number you ordered with.</p>
      {state.error && <p role="alert" id="claim-error" className="border border-alert px-4 py-3 text-sm text-alert">{state.error}</p>}
      {state.done && <p role="status" className="border border-line bg-paper px-4 py-3 text-sm text-ink">{state.done}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="claim-number" className="mb-2 block text-sm text-ink">Order number</label>
          <input id="claim-number" name="number" type="text" maxLength={20} placeholder="ZV-10042" defaultValue={state.number ?? ""} aria-describedby={state.error ? "claim-error" : undefined} className={`${input} ${state.error ? "border-alert" : "border-line"}`} />
        </div>
        <div>
          <label htmlFor="claim-phone" className="mb-2 block text-sm text-ink">Mobile number</label>
          <input id="claim-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={20} placeholder="0300 1234567" defaultValue={state.phone ?? ""} aria-describedby={state.error ? "claim-error" : undefined} className={`${input} ${state.error ? "border-alert" : "border-line"}`} />
        </div>
      </div>
      <button type="submit" disabled={pending} className="label inline-flex min-h-12 items-center border border-ink px-8 text-ink transition-colors duration-300 hover:bg-ink hover:text-paper disabled:cursor-not-allowed disabled:border-line disabled:text-stone">
        {pending ? "Adding…" : "Add order"}
      </button>
    </form>
  );
}
