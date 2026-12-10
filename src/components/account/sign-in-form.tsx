"use client";

import { useActionState, useEffect, useRef } from "react";
import { signInAction, type SignInState } from "@/app/(shop)/account/actions";

const input = "min-h-12 w-full border bg-paper px-4 text-base text-ink placeholder:text-stone focus:border-ink focus:outline-none";
const button = "label flex min-h-13 w-full items-center justify-center bg-ink px-8 text-paper transition-colors hover:bg-ink-soft disabled:cursor-not-allowed disabled:bg-mist disabled:text-stone";

/** Email first; then the 6-digit code from the email (or the shopper taps the link in it). */
export function SignInForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<SignInState, FormData>(signInAction, { step: "email" });
  const heading = useRef<HTMLParagraphElement>(null);
  const error = useRef<HTMLParagraphElement>(null);

  // Move focus to what changed, so screen reader and keyboard users are not left behind.
  useEffect(() => {
    if (state.error) error.current?.focus();
    else if (state.step === "code") heading.current?.focus();
  }, [state]);

  const errorBox = state.error && (
    <p ref={error} tabIndex={-1} role="alert" id="sign-in-error" className="border border-alert px-4 py-3 text-sm text-alert focus:outline-none">
      {state.error}
    </p>
  );

  if (state.step === "code" && state.email) {
    return (
      <form action={action} className="mt-8 space-y-6" noValidate>
        <p ref={heading} tabIndex={-1} className="text-sm leading-relaxed text-ink focus:outline-none">
          We sent a code and a sign-in link to <span className="font-medium">{state.masked}</span>. Type the code here, or tap the link in the email.
        </p>
        {errorBox}
        <input type="hidden" name="intent" value="code" />
        <input type="hidden" name="email" value={state.email} />
        <input type="hidden" name="next" value={next} />
        <div>
          <label htmlFor="code" className="mb-2 block text-sm text-ink">6-digit code</label>
          <input
            id="code"
            name="code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={9}
            required
            aria-invalid={state.error ? true : undefined}
            aria-describedby={state.error ? "sign-in-error" : undefined}
            className={`${input} tracking-[0.3em] ${state.error ? "border-alert" : "border-line"}`}
          />
        </div>
        <button type="submit" disabled={pending} className={button}>{pending ? "Checking…" : "Sign in"}</button>
        <p className="text-xs leading-relaxed text-stone">No email? Check your spam folder. The code works for 15 minutes.</p>
      </form>
    );
  }

  return (
    <form action={action} className="mt-8 space-y-6" noValidate>
      {errorBox}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
      <input type="hidden" name="next" value={next} />
      <div>
        <label htmlFor="email" className="mb-2 block text-sm text-ink">Email address</label>
        <input
          id="email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          maxLength={254}
          required
          defaultValue={state.email ?? ""}
          aria-invalid={state.error ? true : undefined}
          aria-describedby={state.error ? "sign-in-error" : "email-hint"}
          className={`${input} ${state.error ? "border-alert" : "border-line"}`}
        />
        <p id="email-hint" className="mt-1.5 text-xs text-stone">We email you a code. No password to remember.</p>
      </div>
      <button type="submit" disabled={pending} className={button}>{pending ? "Sending…" : "Email me a code"}</button>
    </form>
  );
}
