import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DeleteAccountForm, DetailsForm } from "@/components/account/account-forms";
import { SignOutButton } from "@/components/account/sign-out-button";
import { requireAccount } from "@/lib/account/session";

export const metadata: Metadata = { title: "Your details", robots: { index: false, follow: false } };

export default function DetailsPage() {
  return (
    <div className="mx-auto max-w-xl px-4 pb-20 pt-10 md:px-10 md:pb-28 md:pt-16">
      <p className="label text-stone"><Link href="/account" className="underline-offset-4 hover:underline">Your account</Link></p>
      <h1 className="mt-3 font-display text-4xl font-light text-ink md:text-5xl">Your details</h1>
      <Suspense fallback={<p className="py-16 text-center text-sm text-stone">Loading…</p>}>
        <Details />
      </Suspense>
    </div>
  );
}

async function Details() {
  const account = await requireAccount("/account/details");
  return (
    <>
      <p className="mt-3 break-all text-sm text-stone">Signed in as {account.email}. To use another email, sign out and sign in with it.</p>
      <div className="mt-8">
        <DetailsForm name={account.name} phone={account.phone} />
      </div>

      <section aria-labelledby="devices" className="mt-12 border-t border-line pt-8">
        <h2 id="devices" className="font-display text-2xl text-ink">Signing out</h2>
        <p className="mt-2 text-sm text-stone">Lost a phone, or signed in somewhere public? Sign out everywhere at once.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <SignOutButton />
          <SignOutButton everywhere />
        </div>
      </section>

      <section aria-labelledby="delete" className="mt-12 border-t border-line pt-8">
        <h2 id="delete" className="font-display text-2xl text-ink">Delete your account</h2>
        <p className="mt-2 text-sm leading-relaxed text-stone">
          Your addresses, saved wishlist and sign-ins are deleted at once. Your orders stay with us for our records, and you can still find them with Track order. To have
          those removed too, <Link href="/contact" className="text-ink underline underline-offset-4">contact us</Link>.
        </p>
        <div className="mt-6">
          <DeleteAccountForm />
        </div>
      </section>
    </>
  );
}
