import type { Metadata } from "next";
import { ContentPage } from "@/components/content/content-page";

export const metadata: Metadata = {
  title: "Care guide",
  description: "How to keep 925 sterling silver bright and plated fashion jewelry looking new.",
};

export default function CarePage() {
  return (
    <ContentPage title="Care guide" intro="A little care keeps every piece looking the way it did the day it arrived.">
      <h2>Every piece</h2>
      <ul>
        <li>Put jewelry on last, after perfume, lotion and hairspray, and take it off first.</li>
        <li>Take it off to shower, swim, exercise, clean or sleep.</li>
        <li>Store each piece on its own in its pouch or box, away from damp, so pieces do not scratch or tangle.</li>
        <li>Wipe it with a soft, dry cloth after wearing.</li>
      </ul>

      <h2>925 sterling silver</h2>
      <p>
        Sterling silver is 92.5% pure silver. It darkens over time when it meets air and moisture: this is normal, and a sign it is real silver. Wearing it often actually slows tarnish.
      </p>
      <ul>
        <li>Polish gently with a silver polishing cloth to bring the shine back.</li>
        <li>For a deeper clean, wash in warm water with a drop of mild soap, rinse and dry completely.</li>
        <li>Keep it in the zip pouch it came in: less air means less tarnish.</li>
        <li>Avoid silver dips on pieces with stones or oxidised (dark) detail.</li>
      </ul>

      <h2>Fashion jewelry (plated)</h2>
      <p>Our fashion pieces have a thin layer of gold or rhodium over a base metal. The plating lasts longest when it stays dry and is not rubbed.</p>
      <ul>
        <li>Keep it away from water, sweat, perfume and sanitiser.</li>
        <li>Wipe with a soft, dry cloth only. No polish, no dips, no brushes.</li>
        <li>Store it flat and apart from other pieces.</li>
      </ul>

      <h2>Stones and pearls</h2>
      <ul>
        <li>Wipe with a damp cloth and dry straight away.</li>
        <li>Pearls are soft: put them on after make-up and keep them away from anything sharp.</li>
      </ul>
    </ContentPage>
  );
}
