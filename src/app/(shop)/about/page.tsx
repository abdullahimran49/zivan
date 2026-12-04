import type { Metadata } from "next";
import Link from "next/link";
import { ContentPage } from "@/components/content/content-page";

export const metadata: Metadata = {
  title: "About us",
  description: "ZIVAN makes 925 sterling silver and fashion jewelry for every day, delivered across Pakistan.",
};

export default function AboutPage() {
  return (
    <ContentPage title="About ZIVAN" intro="Jewelry made to be worn, not kept for best. Two lines, one standard: pieces you can trust, delivered to your door anywhere in Pakistan.">
      <h2>Two lines</h2>
      <p>
        <strong><Link href="/silver">Silver Jewelry</Link></strong> is 925 sterling silver, stamped and sent with an authenticity card. Calm, fine pieces meant to last for years.
      </p>
      <p>
        <strong><Link href="/fashion">Fashion Jewelry</Link></strong> is playful and current: plated pieces for styling, layering and gifting, with the plating and base metal always stated.
      </p>

      <h2>What we promise</h2>
      <ul>
        <li><strong>Honest materials.</strong> Every product says exactly what it is made of. Silver is 925, never plated brass sold as silver.</li>
        <li><strong>Real photographs.</strong> Each piece is shown on its own and worn, so you can judge its size before you buy.</li>
        <li><strong>Pay when it arrives.</strong> Cash on delivery across Pakistan, with free gift wrap.</li>
        <li><strong>Easy exchanges.</strong> Unworn pieces can be exchanged or returned within 7 days of delivery.</li>
      </ul>

      <h2>Est. 2026</h2>
      <p>ZIVAN is a young brand, and we read every message. If something is not right, or you have an idea for a piece, <Link href="/contact">tell us</Link>.</p>
    </ContentPage>
  );
}
