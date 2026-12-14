import type { Metadata } from "next";
import { ContentPage } from "@/components/content/content-page";
import { PrintSizerButton } from "@/components/content/print-sizer-button";

export const metadata: Metadata = {
  title: "Size guide",
  description: "Find your ring size at home with our chart and printable ring sizer, and choose a chain length.",
  alternates: { canonical: "/size-guide" },
};

/** US ring sizes we stock (D7), with inside diameter and circumference in millimetres. */
const rings = [
  { size: "6", diameter: 16.5, circumference: 51.9 },
  { size: "7", diameter: 17.3, circumference: 54.4 },
  { size: "8", diameter: 18.1, circumference: 57.0 },
  { size: "9", diameter: 19.0, circumference: 59.5 },
  { size: "10", diameter: 19.8, circumference: 62.1 },
];

const chains = [
  { length: "40 cm (16 in)", sits: "At the base of the neck, like a choker" },
  { length: "45 cm (18 in)", sits: "Just below the collarbone. The most popular length" },
  { length: "50 cm (20 in)", sits: "A little below the collarbone" },
  { length: "55 cm (22 in)", sits: "At the top of the chest, good for layering" },
];

export default function SizeGuidePage() {
  return (
    <ContentPage title="Size guide" intro="Rings come in US sizes 6 to 10. Measure at home in a minute with a ring you own, a strip of paper, or our printable sizer." wide>
      <h2>Ring sizes</h2>
      <div tabIndex={0} role="region" aria-label="Ring size chart, scrolls sideways" className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <caption className="sr-only">US ring sizes with the inside diameter and inside circumference of the ring</caption>
          <thead>
            <tr className="border-b border-ink text-ink">
              <th scope="col" className="py-3 pr-4 font-medium">US size</th>
              <th scope="col" className="py-3 pr-4 font-medium">Diameter</th>
              <th scope="col" className="py-3 font-medium">Circumference</th>
            </tr>
          </thead>
          <tbody>
            {rings.map((r) => (
              <tr key={r.size} className="border-b border-line">
                <th scope="row" className="py-3 pr-4 font-medium text-ink">{r.size}</th>
                <td className="py-3 pr-4 tabular-nums">{r.diameter.toFixed(1)} mm</td>
                <td className="py-3 tabular-nums">{r.circumference.toFixed(1)} mm</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>With a ring you own</h3>
      <p>Lay a ring that fits the finger you want on a ruler and measure straight across the inside, edge to edge. Find that diameter in the chart.</p>

      <h3>With a strip of paper</h3>
      <ol>
        <li>Wrap a thin strip of paper around the base of your finger, snug but able to slide over the knuckle.</li>
        <li>Mark where the paper meets, lay it flat and measure the length in millimetres.</li>
        <li>Find that circumference in the chart. Between two sizes? Choose the larger one.</li>
      </ol>
      <p>Measure at the end of the day, when fingers are warm and at their largest.</p>

      <h3>With our printable sizer</h3>
      <p>
        Print this page at <strong>100% scale</strong> (not &ldquo;fit to page&rdquo;). Check the 50 mm line with a ruler, cut out the strip, wrap it around your finger and read your size where the end meets.
      </p>
      <div>
        <PrintSizerButton />
      </div>
      <figure id="ring-sizer" className="mt-6 border border-dashed border-line bg-paper p-4">
        <RingSizer />
        <figcaption className="mt-2 text-xs text-stone">Printable ring sizer. Cut along the outline, wrap it round your finger, read the size at the slit.</figcaption>
      </figure>

      <h2>Chain lengths</h2>
      <p>Each necklace shows its length. As a guide:</p>
      <div tabIndex={0} role="region" aria-label="Chain length guide, scrolls sideways" className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <caption className="sr-only">Where each chain length sits</caption>
          <thead>
            <tr className="border-b border-ink text-ink">
              <th scope="col" className="py-3 pr-4 font-medium">Length</th>
              <th scope="col" className="py-3 font-medium">Where it sits</th>
            </tr>
          </thead>
          <tbody>
            {chains.map((c) => (
              <tr key={c.length} className="border-b border-line">
                <th scope="row" className="whitespace-nowrap py-3 pr-4 font-medium text-ink">{c.length}</th>
                <td className="py-3">{c.sits}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>Not sure? Message us a photo and we will help you choose.</p>
    </ContentPage>
  );
}

/**
 * A paper strip drawn in real millimetres (the SVG's units are mm, so it prints true at 100%).
 * Size marks sit at each size's circumference from the slit.
 */
function RingSizer() {
  const start = 10; // mm from the left edge to the slit
  const length = 80;
  return (
    <svg viewBox={`0 0 ${length + 20} 34`} width={`${length + 20}mm`} height="34mm" className="h-auto max-w-full" role="img" aria-labelledby="sizer-title">
      <title id="sizer-title">Ring sizer strip marked with US sizes 6 to 10, and a 50 millimetre check line</title>
      <rect x="2" y="2" width={length + 16} height="16" fill="none" stroke="currentColor" strokeWidth="0.3" strokeDasharray="1.5 1" />
      <line x1={start} y1="4" x2={start} y2="16" stroke="currentColor" strokeWidth="0.4" />
      <text x={start + 1} y="7" fontSize="2.4" fill="currentColor">slit</text>
      {Array.from({ length: 71 }, (_, mm) => (
        <line key={mm} x1={start + mm} y1="18" x2={start + mm} y2={mm % 10 === 0 ? 14 : mm % 5 === 0 ? 15.5 : 16.5} stroke="currentColor" strokeWidth="0.15" />
      ))}
      {rings.map((r, i) => (
        <g key={r.size}>
          <line x1={start + r.circumference} y1={i % 2 ? 9.4 : 5.6} x2={start + r.circumference} y2="14" stroke="currentColor" strokeWidth="0.3" />
          {/* Sizes sit about 2.5 mm apart, so labels alternate above and below the marks. */}
          <text x={start + r.circumference} y={i % 2 ? 8.6 : 4.8} fontSize="3" textAnchor="middle" fill="currentColor" stroke="var(--color-paper)" strokeWidth="0.8" paintOrder="stroke">
            {r.size}
          </text>
        </g>
      ))}
      <line x1={start} y1="27" x2={start + 50} y2="27" stroke="currentColor" strokeWidth="0.4" />
      <line x1={start} y1="25.5" x2={start} y2="28.5" stroke="currentColor" strokeWidth="0.4" />
      <line x1={start + 50} y1="25.5" x2={start + 50} y2="28.5" stroke="currentColor" strokeWidth="0.4" />
      <text x={start + 52} y="28" fontSize="2.6" fill="currentColor">This line is 50 mm</text>
    </svg>
  );
}
