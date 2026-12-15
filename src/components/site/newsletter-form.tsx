"use client";

import { useState, useTransition } from "react";
import { newsletterSignUp } from "./newsletter-actions";

/**
 * Email sign-up. Sent by a Server Action (never in the URL); the address stays in the box if it is
 * refused. The boxes are left to the browser (read on submit, not held in React state): on a slow
 * phone someone can type before the page's script has loaded, and a React-held value would wipe it.
 */
export function NewsletterForm() {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();

  if (done) {
    return (
      <p role="status" className="mt-8 border border-line bg-ivory px-6 py-5 text-sm text-ink">
        Thank you. You are on the list.
      </p>
    );
  }

  return (
    <form
      method="post"
      noValidate
      className="mt-8"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const email = String(form.get("email") ?? "");
        const website = String(form.get("website") ?? "");
        startTransition(async () => {
          try {
            const result = await newsletterSignUp(email, website);
            if (result.ok) setDone(true);
            else setError(result.error);
          } catch {
            setError("We could not sign you up just now. Please try again in a moment.");
          }
        });
      }}
    >
      <div className="flex flex-col gap-3 sm:flex-row">
        <label htmlFor="newsletter-email" className="sr-only">
          Email address
        </label>
        <input
          id="newsletter-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          onChange={() => setError(null)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "newsletter-error" : undefined}
          placeholder="Email address"
          className="min-h-12 flex-1 border border-line bg-paper px-4 text-sm text-ink placeholder:text-stone focus:border-ink focus:outline-none aria-invalid:border-alert"
        />
        {/* Left empty by people; bots fill every field. */}
        <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
        <button type="submit" disabled={pending} className="label min-h-12 bg-ink px-8 text-paper transition-colors hover:bg-ink-soft disabled:bg-ink-soft">
          {pending ? "Signing up" : "Subscribe"}
        </button>
      </div>
      {error && (
        <p id="newsletter-error" role="alert" className="mt-3 text-sm text-alert">
          {error}
        </p>
      )}
    </form>
  );
}
