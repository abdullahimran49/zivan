import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronRight, Heart, MapPin, UserRound } from "lucide-react";
import { ClaimOrderForm } from "@/components/account/claim-order-form";
import { SignOutButton } from "@/components/account/sign-out-button";
import { accountOrders } from "@/lib/account/accounts";
import { shopperOrderStatus } from "@/lib/account/rules";
import { requireAccount } from "@/lib/account/session";
import { formatPKR } from "@/lib/money";
import { orderCode } from "@/lib/pakistan";

export const metadata: Metadata = { title: "Your account", robots: { index: false, follow: false }, referrer: "no-referrer" };

const day = new Intl.DateTimeFormat("en-PK", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Karachi" });

export default function AccountPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-10 md:px-10 md:pb-28 md:pt-16">
      <Suspense fallback={<p className="py-16 text-center text-sm text-stone">Loading your account…</p>}>
        <Account />
      </Suspense>
    </div>
  );
}

async function Account() {
  const account = await requireAccount("/account");
  const orders = await accountOrders(account.id);
  const first = account.name?.split(" ")[0];
  return (
    <>
      <p className="label text-stone">Your account</p>
      <h1 className="mt-3 font-display text-4xl font-light text-ink md:text-5xl">{first ? `Hello, ${first}` : "Hello"}</h1>
      <p className="mt-2 break-all text-sm text-stone">Signed in as {account.email}</p>

      <nav aria-label="Account" className="mt-8">
        <ul className="grid gap-3 sm:grid-cols-3">
          {[
            { href: "/account/addresses", label: "Addresses", text: "For a quicker checkout", icon: MapPin },
            { href: "/wishlist", label: "Wishlist", text: "Saved on every device", icon: Heart },
            { href: "/account/details", label: "Your details", text: "Name, mobile, sign out", icon: UserRound },
          ].map(({ href, label, text, icon: Icon }) => (
            <li key={href}>
              <Link href={href} className="flex min-h-16 items-center gap-3 border border-line bg-paper px-4 py-3 transition-colors duration-300 hover:border-ink">
                <Icon className="h-5 w-5 shrink-0 text-gold" strokeWidth={1.25} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-ink">{label}</span>
                  <span className="block text-xs text-stone">{text}</span>
                </span>
                <ChevronRight className="h-4 w-4 text-stone" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <section aria-labelledby="orders" className="mt-12">
        <h2 id="orders" className="font-display text-2xl text-ink">Your orders</h2>
        {orders.length === 0 ? (
          <p className="mt-3 text-sm text-stone">Orders you place while signed in appear here. Add one you placed before below.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line border-y border-line">
            {orders.map((o) => (
              <li key={o.id}>
                <Link href={o.link} className="flex items-center justify-between gap-4 py-4 hover:bg-ivory">
                  <span className="min-w-0">
                    <span className="block text-sm text-ink">
                      Order {orderCode(o.number)} <span className="label ml-2 text-stone">{shopperOrderStatus[o.status] ?? o.status}</span>
                    </span>
                    <span className="block truncate text-xs text-stone">
                      {day.format(o.createdAt)} · {o.items.map((i) => (i.quantity > 1 ? `${i.name} × ${i.quantity}` : i.name)).join(", ")}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2 text-sm text-ink tabular-nums">
                    {formatPKR(o.totalMinor)}
                    <ChevronRight className="h-4 w-4 text-stone" aria-hidden />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <details className="group mt-6 border border-line bg-ivory p-5">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-sm text-ink [&::-webkit-details-marker]:hidden">
            Add an order you placed without signing in
            <span aria-hidden className="text-lg font-light text-stone transition-transform duration-300 group-open:rotate-45">+</span>
          </summary>
          <ClaimOrderForm />
        </details>
      </section>

      <div className="mt-12 border-t border-line pt-6">
        <SignOutButton />
      </div>
    </>
  );
}
