import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { deleteAddressAction } from "@/app/(shop)/account/actions";
import { AddressForm } from "@/components/account/account-forms";
import { accountAddresses } from "@/lib/account/accounts";
import { ACCOUNT_RULES } from "@/lib/account/rules";
import { requireAccount } from "@/lib/account/session";
import { formatPkMobile } from "@/lib/pakistan";

export const metadata: Metadata = { title: "Your addresses", robots: { index: false, follow: false } };

export default function AddressesPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-10 md:px-10 md:pb-28 md:pt-16">
      <p className="label text-stone"><Link href="/account" className="underline-offset-4 hover:underline">Your account</Link></p>
      <h1 className="mt-3 font-display text-4xl font-light text-ink md:text-5xl">Addresses</h1>
      <p className="mt-3 text-sm text-stone">The one marked for checkout fills in your delivery details when you order.</p>
      <Suspense fallback={<p className="py-16 text-center text-sm text-stone">Loading…</p>}>
        <Addresses />
      </Suspense>
    </div>
  );
}

async function Addresses() {
  const account = await requireAccount("/account/addresses");
  const addresses = await accountAddresses(account.id);
  return (
    <>
      {addresses.length > 0 && (
        <ul className="mt-8 space-y-4">
          {addresses.map((a) => (
            <li key={a.id} className="border border-line bg-paper p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <address className="text-sm not-italic leading-relaxed text-ink">
                  {a.name}
                  <br />
                  {a.line1}
                  {a.area && <>, {a.area}</>}
                  <br />
                  {a.city} · {formatPkMobile(a.phone)}
                </address>
                {a.isDefault && <span className="label border border-gold px-2 py-1 text-ink">For checkout</span>}
              </div>
              <div className="mt-4 flex flex-wrap items-start gap-x-6 gap-y-3">
                <details className="group w-full sm:w-auto sm:flex-1">
                  <summary className="label inline-flex min-h-11 cursor-pointer list-none items-center text-ink underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden">
                    Edit<span className="sr-only"> the address for {a.name}, {a.line1}</span>
                  </summary>
                  <div className="mt-4">
                    <AddressForm address={a} />
                  </div>
                </details>
                <form action={deleteAddressAction}>
                  <input type="hidden" name="id" value={a.id} />
                  <button type="submit" className="label inline-flex min-h-11 items-center text-alert underline-offset-4 hover:underline">
                    Remove<span className="sr-only"> the address for {a.name}, {a.line1}</span>
                  </button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}
      {addresses.length < ACCOUNT_RULES.maxAddresses ? (
        <section aria-labelledby="add-address" className="mt-10 border-t border-line pt-8">
          <h2 id="add-address" className="font-display text-2xl text-ink">{addresses.length ? "Add another address" : "Add an address"}</h2>
          <div className="mt-6">
            <AddressForm />
          </div>
        </section>
      ) : (
        <p className="mt-8 text-sm text-stone">You have {ACCOUNT_RULES.maxAddresses} addresses saved, the most we keep. Remove one to add another.</p>
      )}
    </>
  );
}
