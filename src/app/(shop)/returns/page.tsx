import type { Metadata } from "next";
import Link from "next/link";
import { ContentPage } from "@/components/content/content-page";
import { EXCHANGE_RULES } from "@/lib/exchanges/rules";
import { formatPKR } from "@/lib/money";
import { getStoreSettings } from "@/lib/settings";

export const metadata: Metadata = {
  title: "Returns and exchanges",
  description: `Exchange or return unworn pieces within ${EXCHANGE_RULES.windowDays} days of delivery. Ask from your order page; a courier collects from your door.`,
};

export default async function ReturnsPage() {
  const { deliveryFeeMinor } = await getStoreSettings();
  const fee = formatPKR(deliveryFeeMinor);
  const days = EXCHANGE_RULES.windowDays;
  return (
    <ContentPage title="Returns and exchanges" intro={`Changed your mind, or need another size? Unworn pieces can be exchanged or returned within ${days} days of delivery.`}>
      <h2>What can come back</h2>
      <ul>
        <li>Any piece, earrings included, within <strong>{days} days</strong> of the day it was delivered.</li>
        <li>Unworn, undamaged, in its box with its pouch and authenticity card.</li>
      </ul>

      <h2>How to ask</h2>
      <ol>
        <li>Open your order from <Link href="/track">Track order</Link> (order number and mobile number), or from the link on your order page.</li>
        <li>Choose <strong>Exchange or return a piece</strong>, pick the pieces and tell us what happened.</li>
        <li>We reply within a working day and book a courier to collect the piece from your address.</li>
      </ol>
      <p>
        You can also message us on WhatsApp from the <Link href="/contact">Contact</Link> page.
      </p>

      <h2>Who pays the delivery</h2>
      <ul>
        <li><strong>The piece was faulty, damaged or not what you ordered:</strong> we pay all delivery, both ways.</li>
        <li><strong>Any other reason</strong> (a different size, a change of mind): a {fee} delivery fee, once. It is taken off your refund, or added to your exchange.</li>
      </ul>

      <h2>Exchanges</h2>
      <p>
        When the piece is back with us and checked, we send the new one as a fresh order. If the new piece costs more, pay the difference in cash on delivery. If it costs less, we refund the difference.
      </p>

      <h2>Refunds</h2>
      <p>
        Because you paid in cash, we refund by bank transfer, JazzCash, Easypaisa or Raast. We ask for your account details on WhatsApp once the piece is back and checked, and keep a receipt of the transfer. You can see the refund on your order page.
      </p>
      <p>We refund what you paid for the pieces, after any delivery fee above. A piece that comes back worn or damaged may not be accepted; we will explain why on your order page.</p>
    </ContentPage>
  );
}
