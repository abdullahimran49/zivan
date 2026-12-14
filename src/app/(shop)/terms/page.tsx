import type { Metadata } from "next";
import Link from "next/link";
import { ContentPage } from "@/components/content/content-page";
import { EXCHANGE_RULES } from "@/lib/exchanges/rules";

export const metadata: Metadata = {
  title: "Terms",
  description: "The terms for buying from ZIVAN: prices, orders, cash on delivery, exchanges and refunds.",
};

/** Draft for the client's adviser to approve (S8). */
export default function TermsPage() {
  return (
    <ContentPage title="Terms of sale" intro="The short version: prices are in rupees, you pay when your order arrives, and unworn pieces can come back within a week.">
      <p className="text-xs">Last updated 5 December 2026.</p>

      <h2>Prices</h2>
      <p>All prices are in Pakistani rupees and include the price of the piece. Delivery is shown separately at checkout. Silver prices can change with the silver rate; the price you see when you place your order is the price you pay.</p>

      <h2>Your order</h2>
      <ul>
        <li>Placing an order is an offer to buy. It is accepted when we confirm it with you by phone or WhatsApp.</li>
        <li>We may cancel an order we cannot confirm within 48 hours, or one with a pricing mistake or a piece that is no longer available. Nothing is owed for a cancelled order.</li>
        <li>Pieces are held for you for a short time while you check out. Until your order is placed, they may sell to someone else.</li>
      </ul>

      <h2>Paying</h2>
      <p>You pay the courier in cash when the parcel arrives. Please only order what you mean to receive: after two refused parcels we may stop offering cash on delivery to that number.</p>

      <h2>Delivery</h2>
      <p>
        Delivery times and fees are on our <Link href="/shipping">Shipping</Link> page. The parcel is yours once you have received it and paid.
      </p>

      <h2>Exchanges and refunds</h2>
      <p>
        Unworn pieces can be exchanged or returned within {EXCHANGE_RULES.windowDays} days of delivery, as set out on our <Link href="/returns">Returns and exchanges</Link> page. This does not affect your rights if a piece is faulty.
      </p>

      <h2>Product details</h2>
      <p>We describe and photograph every piece as accurately as we can. Handmade finishes, stones and screen colours vary slightly from piece to piece.</p>

      <h2>Contact</h2>
      <p>
        Questions about these terms? <Link href="/contact">Contact us</Link>.
      </p>
    </ContentPage>
  );
}
