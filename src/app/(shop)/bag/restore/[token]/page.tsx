import type { Metadata } from "next";
import { Suspense } from "react";
import { RestoreBag } from "@/components/bag/restore-bag";
import { piecesForRestore } from "@/lib/abandoned-cart";

export const metadata: Metadata = { title: "Your bag", robots: { index: false, follow: false } };

/**
 * Where a WhatsApp bag reminder leads: puts the pieces from that checkout back in the bag (on this
 * device, whichever it is), at today's prices, then shows the bag. A bad or expired link says so.
 */
export default function RestoreBagPage({ params }: PageProps<"/bag/restore/[token]">) {
  return (
    <Suspense fallback={<p className="py-16 text-center text-sm text-stone">Finding your pieces…</p>}>
      <Restore params={params} />
    </Suspense>
  );
}

async function Restore({ params }: Pick<PageProps<"/bag/restore/[token]">, "params">) {
  const pieces = await piecesForRestore((await params).token);
  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-20 pt-8 md:px-10 md:pb-28 md:pt-12">
      <RestoreBag
        pieces={(pieces ?? []).map((p) => ({
          variantId: p.variantId,
          quantity: p.quantity,
          available: p.available,
          snapshot: { productId: p.productId, name: p.name, href: p.href, line: p.line, shape: p.shape, variantLabel: p.variantLabel, priceMinor: p.priceMinor },
        }))}
        found={pieces !== null}
      />
    </div>
  );
}
