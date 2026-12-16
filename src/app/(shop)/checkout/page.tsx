import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { CheckoutView } from "@/components/checkout/checkout-view";
import { whatsappConfigured, whatsappOutboxDir } from "@/lib/whatsapp/cloud";

export const metadata: Metadata = {
  title: "Checkout",
  robots: { index: false },
};

export default function CheckoutPage() {
  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-20 pt-8 md:px-10 md:pb-28 md:pt-12">
      <h1 className="font-display text-4xl font-light text-ink md:text-5xl">Checkout</h1>
      <p className="mt-2 text-sm text-stone">No account needed. Cash on delivery across Pakistan.</p>
      <div className="mt-10">
        <Suspense fallback={<p className="py-16 text-center text-sm text-stone">Preparing your checkout…</p>}>
          <Checkout />
        </Suspense>
      </div>
    </div>
  );
}

/** Decided per request: the WhatsApp reminder is offered only where the shop can send it. */
async function Checkout() {
  await connection();
  return <CheckoutView reminders={whatsappConfigured() || whatsappOutboxDir() !== null} />;
}
