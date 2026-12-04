"use client";

import { useActionState } from "react";
import { trackOrderAction, type TrackState } from "@/app/(shop)/track/actions";

const input = "min-h-12 w-full border border-line bg-paper px-4 text-base text-ink placeholder:text-stone focus:border-ink focus:outline-none";

export function TrackForm() {
  const [state, action, pending] = useActionState<TrackState, FormData>(trackOrderAction, {});
  return (
    <form action={action} className="mt-8 space-y-6" aria-describedby={state.error ? "track-error" : undefined}>
      {state.error && (
        <p id="track-error" role="alert" className="border border-alert px-4 py-3 text-sm text-alert">
          {state.error}
        </p>
      )}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
      <div>
        <label htmlFor="track-number" className="mb-2 block text-sm text-ink">Order number</label>
        <input id="track-number" name="number" type="text" required autoComplete="off" autoCapitalize="characters" maxLength={20} defaultValue={state.number} placeholder="ZV-10042" className={input} aria-describedby="track-number-hint" />
        <p id="track-number-hint" className="mt-1.5 text-xs text-stone">In the message we sent when you ordered.</p>
      </div>
      <div>
        <label htmlFor="track-phone" className="mb-2 block text-sm text-ink">Mobile number</label>
        <input id="track-phone" name="phone" type="tel" required autoComplete="tel" inputMode="tel" maxLength={20} defaultValue={state.phone} placeholder="0300 1234567" className={input} />
      </div>
      <button type="submit" disabled={pending} className="label flex min-h-13 w-full items-center justify-center bg-ink px-8 text-paper transition-colors hover:bg-ink-soft disabled:cursor-not-allowed disabled:bg-mist disabled:text-stone">
        {pending ? "Finding…" : "Find my order"}
      </button>
    </form>
  );
}
