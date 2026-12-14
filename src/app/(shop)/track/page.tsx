import type { Metadata } from "next";
import Link from "next/link";
import { TrackForm } from "@/components/exchanges/track-form";

export const metadata: Metadata = {
  title: "Track your order",
  description: "See where your ZIVAN order is, or ask to exchange or return a piece.",
  alternates: { canonical: "/track" },
};

export default function TrackPage() {
  return (
    <div className="mx-auto max-w-md px-4 pb-20 pt-10 md:pb-28 md:pt-16">
      <h1 className="font-display text-4xl font-light text-ink md:text-5xl">Track your order</h1>
      <p className="mt-4 text-sm leading-relaxed text-stone">Enter your order number and the mobile number you ordered with. You can also ask to exchange or return a piece from there.</p>
      <TrackForm />
      <p className="mt-8 text-sm text-stone">
        Cannot find your order number?{" "}
        <Link href="/contact" className="text-ink underline underline-offset-4">Message us</Link>.
      </p>
    </div>
  );
}
