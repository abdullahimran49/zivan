"use client";

import { useState } from "react";

/**
 * Mockup form. It never puts the email in the URL; the real sign-up goes to a
 * Server Action (Resend audience) when the backend is wired.
 */
export function NewsletterForm() {
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <p role="status" className="mt-8 border border-line bg-ivory px-6 py-5 text-sm text-ink">
        Thank you. Your 10% code is on its way to your inbox.
      </p>
    );
  }

  return (
    <form
      method="post"
      className="mt-8 flex flex-col gap-3 sm:flex-row"
      onSubmit={(e) => {
        e.preventDefault();
        setDone(true);
      }}
    >
      <label htmlFor="newsletter-email" className="sr-only">
        Email address
      </label>
      <input
        id="newsletter-email"
        name="email"
        type="email"
        autoComplete="email"
        required
        placeholder="Email address"
        className="min-h-12 flex-1 border border-line bg-paper px-4 text-sm text-ink placeholder:text-stone focus:border-ink focus:outline-none"
      />
      <button type="submit" className="label min-h-12 bg-ink px-8 text-paper transition-colors hover:bg-ink-soft">
        Subscribe
      </button>
    </form>
  );
}
