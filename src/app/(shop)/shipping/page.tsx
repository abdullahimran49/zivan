import type { Metadata } from "next";
import Link from "next/link";
import { ContentPage } from "@/components/content/content-page";
import { formatPKR } from "@/lib/money";
import { getStoreSettings } from "@/lib/settings";

export const metadata: Metadata = {
  title: "Shipping and delivery",
  description: "Cash on delivery across Pakistan in 2 to 5 working days. Free delivery on larger orders.",
};

export default async function ShippingPage() {
  const { deliveryFeeMinor, freeShippingThresholdMinor } = await getStoreSettings();
  const fee = formatPKR(deliveryFeeMinor);
  const free = formatPKR(freeShippingThresholdMinor);
  return (
    <ContentPage title="Shipping and delivery" intro={`We deliver across Pakistan with cash on delivery. Delivery is ${fee}, and free on orders of ${free} or more.`}>
      <h2>How long it takes</h2>
      <p>Most orders arrive in <strong>2 to 5 working days</strong>. Large cities are usually quicker; smaller towns can take a day or two longer.</p>

      <h2>What it costs</h2>
      <ul>
        <li>Orders under {free}: <strong>{fee}</strong>, one flat fee anywhere in Pakistan.</li>
        <li>Orders of {free} or more: <strong>free delivery</strong>.</li>
        <li>Gift wrap with a handwritten note is free on any order.</li>
      </ul>

      <h2>What happens after you order</h2>
      <ol>
        <li><strong>We confirm.</strong> We call or message the mobile number you gave to confirm the order and address. Please keep your phone with you.</li>
        <li><strong>We pack and send it</strong> with our courier, in a ZIVAN box.</li>
        <li><strong>You pay the rider</strong> in cash when the parcel arrives. Please have the exact amount ready.</li>
      </ol>
      <p>If we cannot reach you to confirm, we try again. An order we still cannot confirm after 48 hours is cancelled, and nothing is owed.</p>

      <h2>Following your order</h2>
      <p>
        Use <Link href="/track">Track order</Link> with your order number and mobile number. Once your parcel is with the courier, the tracking number appears there.
      </p>

      <h2>If you are not home</h2>
      <p>The courier will try again or call you. If a parcel cannot be delivered, it comes back to us and the order is closed; message us if you would still like it.</p>
      <p>Please only order what you mean to receive. A parcel refused at the door costs us the delivery both ways, so after two refused parcels we stop offering cash on delivery to that number.</p>
    </ContentPage>
  );
}
