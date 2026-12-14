import type { Metadata } from "next";
import Link from "next/link";
import { ContentPage } from "@/components/content/content-page";
import { EVENT_RETENTION_DAYS } from "@/lib/analytics/events";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What ZIVAN collects, why, who sees it and how long we keep it.",
};

/**
 * Describes what the site actually does (checked against the code: checkout, the visit log, staff
 * access, exchanges). Draft for the client's adviser to approve (S8); update it with any change.
 */
export default function PrivacyPage() {
  return (
    <ContentPage title="Privacy" intro="We collect only what we need to deliver your order and run the shop, and we never sell it.">
      <p className="text-xs">Last updated 5 December 2026.</p>

      <h2>What we collect when you order</h2>
      <ul>
        <li>Your name, mobile number and delivery address, and a gift note if you add one.</li>
        <li>What you ordered, what it cost, and the order&apos;s progress.</li>
        <li>If you ask for a refund, the account you want it sent to and the transfer receipt.</li>
      </ul>
      <p>We use these to confirm, pack, deliver, exchange and refund your order, and to answer you. We do not ask for card details: you pay in cash on delivery.</p>

      <h2>Who sees it</h2>
      <ul>
        <li><strong>Our team</strong>, each person only as their job needs. Packers see your name and address, not your phone number. Every staff account uses two-step sign-in, and changes are logged.</li>
        <li><strong>Our courier</strong> receives your name, phone and address to deliver or collect a parcel.</li>
        <li><strong>Our service providers</strong> store and run the site for us (hosting, database, file storage) and may not use your details for anything else.</li>
      </ul>
      <p>We never sell or rent your details, and we do not share them with advertisers.</p>

      <h2>How we measure the shop</h2>
      <p>
        To see which pages and pieces people visit, the site sets one cookie, <code>zv_vid</code>, holding a random number. It records the page, the piece viewed and whether something was added to the bag. It does not record your IP address, your device details or anything you type, and it is not linked to your name or phone. These records are deleted after {EVENT_RETENTION_DAYS} days.
      </p>
      <p>If your browser sends &ldquo;Do Not Track&rdquo; or &ldquo;Global Privacy Control&rdquo;, we record nothing at all. There are no advertising or tracking tags from other companies on this site.</p>
      <p>Your bag is kept in your own browser until you check out.</p>
      <p>
        To stop one person holding all the stock or flooding the shop, checkout keeps a scrambled, one-way code made from your internet address while pieces are held for you (about 15 minutes). The address itself is never stored.
      </p>

      <h2>How long we keep it</h2>
      <ul>
        <li>Orders, exchanges and refunds: as long as the law requires us to keep sales records.</li>
        <li>Visit records: {EVENT_RETENTION_DAYS} days.</li>
      </ul>

      <h2>Your choices</h2>
      <p>
        You can ask to see the details we hold about you, correct them, or delete what we do not need to keep. <Link href="/contact">Contact us</Link> from the mobile number you ordered with.
      </p>
    </ContentPage>
  );
}
