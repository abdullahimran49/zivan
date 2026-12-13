"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Diamond } from "@/components/brand/logo";

/** A server error's reference: the digest matches the server log, and never reveals the message. */
export function errorReference(error: unknown) {
  return error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : null;
}

/**
 * What a shopper sees when a page fails to load: an apology, Try again (re-fetches the page) and a way
 * back into the shop. The reference matches the server log, so the team can find the failure when
 * a shopper reports it.
 */
export function ShopErrorPanel({ error, retry }: { error: unknown; retry: () => void }) {
  const reference = errorReference(error);
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex flex-1 items-center bg-ivory">
      <div className="mx-auto max-w-xl px-6 py-24 text-center animate-fade-up">
        <Diamond className="mx-auto w-12" />
        <p className="label mt-8 text-stone">Something went wrong</p>
        <h1 className="mt-4 text-balance font-display text-4xl font-light text-ink md:text-5xl">This page did not load</h1>
        <p className="mt-4 text-pretty text-sm leading-relaxed text-stone">
          Please try again in a moment. Your bag is saved on this device, so nothing in it is lost.
        </p>
        <div className="mx-auto mt-10 grid max-w-sm grid-cols-2 gap-3 sm:flex sm:max-w-none sm:justify-center">
          <button
            type="button"
            onClick={() => retry()}
            className="label col-span-2 inline-flex min-h-12 items-center justify-center bg-ink px-8 text-paper transition-colors duration-300 hover:bg-ink-soft"
          >
            Try again
          </button>
          <Link
            href="/"
            className="label col-span-2 inline-flex min-h-12 items-center justify-center border border-ink px-8 text-ink transition-colors duration-300 hover:bg-ink hover:text-paper"
          >
            Back to home
          </Link>
        </div>
        {reference && <p className="mt-8 text-xs text-stone">Reference: {reference}</p>}
      </div>
    </div>
  );
}
