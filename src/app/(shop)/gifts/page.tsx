import type { Metadata } from "next";
import Link from "next/link";
import { Gift, PenLine, RefreshCcw, Wallet } from "lucide-react";
import { ProductPhoto } from "@/components/product/photo";
import { ProductRow } from "@/components/product/product-row";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { ButtonLink } from "@/components/ui/button-link";
import { JewelPlaceholder } from "@/components/ui/jewel-placeholder";
import { SectionHeading } from "@/components/ui/section-heading";
import { getCollection, getGiftCounts, getGiftPieces, getSets } from "@/lib/catalog";
import type { CatalogProduct } from "@/lib/catalog-types";
import { EXCHANGE_RULES } from "@/lib/exchanges/rules";
import { giftEditsIn, type GiftEdit } from "@/lib/gifts";

export const metadata: Metadata = {
  title: "Gifts",
  description: "Jewelry gifts for Eid, weddings, birthdays and anniversaries, by price and by who it is for. Free gift wrap and a handwritten note.",
  alternates: { canonical: "/gifts" },
};

const pieces = (n: number) => `${n} ${n === 1 ? "piece" : "pieces"}`;

export default async function GiftsPage() {
  const [counts, bestsellers, sets] = await Promise.all([getGiftCounts(), getCollection("bestsellers"), getSets()]);
  // Edits with nothing in them are not offered, so no tile leads to an empty page.
  const offered = (edits: GiftEdit[]) => edits.filter((e) => (counts[e.slug] ?? 0) > 0);
  const occasions = offered(giftEditsIn("occasion"));
  const recipients = offered(giftEditsIn("recipient"));
  const prices = offered(giftEditsIn("price"));
  const covers = new Map(await Promise.all([...occasions, ...recipients].map(async (e) => [e.slug, (await getGiftPieces(e.slug))?.[0]] as const)));

  const promises = [
    { Icon: Gift, title: "Boxed and ready", text: "Every piece arrives in a ZIVAN box with a pouch." },
    { Icon: PenLine, title: "A handwritten note", text: "Choose free gift wrap at checkout and add your message." },
    { Icon: RefreshCcw, title: "Easy exchanges", text: `Unworn pieces can be exchanged within ${EXCHANGE_RULES.windowDays} days of delivery.` },
    { Icon: Wallet, title: "Pay on delivery", text: "Cash on delivery anywhere in Pakistan." },
  ];

  return (
    <div className="pb-20 md:pb-28">
      <header className="bg-ivory">
        <div className="mx-auto max-w-[1440px] px-4 pb-10 pt-5 md:px-10 md:pb-14 md:pt-6">
          <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Gifts" }]} />
          <p className="label mt-8 text-stone md:mt-12">The gift edit</p>
          <h1 className="mt-3 font-display text-4xl font-light text-ink md:text-6xl">
            A gift they will <em>keep forever</em>
          </h1>
          <p className="mt-4 max-w-lg text-sm leading-relaxed text-stone md:text-base">Find the right piece by occasion, by who it is for, or by what you want to spend.</p>
          <ul className="mt-10 grid gap-6 border-t border-line pt-8 sm:grid-cols-2 lg:grid-cols-4">
            {promises.map(({ Icon, title, text }) => (
              <li key={title} className="flex gap-4">
                <Icon className="mt-0.5 h-5 w-5 shrink-0 text-gold" strokeWidth={1.5} aria-hidden />
                <div>
                  <p className="text-sm text-ink">{title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-stone">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </header>

      {occasions.length > 0 && (
        <section aria-labelledby="by-occasion" className="mx-auto max-w-[1440px] px-4 pt-16 md:px-10 md:pt-24">
          <SectionHeading id="by-occasion" eyebrow="Shop by" title="Occasion" />
          <Tiles edits={occasions} covers={covers} counts={counts} />
        </section>
      )}

      {recipients.length > 0 && (
        <section aria-labelledby="by-recipient" className="mx-auto max-w-[1440px] px-4 pt-16 md:px-10 md:pt-24">
          <SectionHeading id="by-recipient" eyebrow="Shop by" title="Who it is for" />
          <Tiles edits={recipients} covers={covers} counts={counts} />
        </section>
      )}

      {prices.length > 0 && (
        <section aria-labelledby="by-price" className="mx-auto max-w-[1440px] px-4 pt-16 md:px-10 md:pt-24">
          <SectionHeading id="by-price" eyebrow="Shop by" title="Price" />
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {prices.map((e) => (
              <li key={e.slug}>
                <Link href={`/gifts/${e.slug}`} className="group flex min-h-20 items-center justify-between gap-4 border border-line px-5 transition-colors hover:border-ink">
                  <span>
                    <span className="block font-display text-xl text-ink">{e.name}</span>
                    <span className="text-xs text-stone">{pieces(counts[e.slug])}</span>
                  </span>
                  <span aria-hidden className="text-gold transition-transform duration-300 group-hover:translate-x-1">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {sets.length > 0 && (
        <section aria-labelledby="gift-sets" className="mx-auto mt-16 max-w-[1440px] px-4 md:mt-24 md:px-10">
          <div className="grid items-center gap-8 bg-sand px-6 py-12 md:grid-cols-2 md:px-14 md:py-16">
            <div>
              <p className="label text-stone">Ready to give</p>
              <h2 id="gift-sets" className="mt-2 font-display text-3xl font-light text-ink md:text-[2.75rem]">
                Matching sets
              </h2>
              <p className="mt-3 max-w-sm text-sm leading-relaxed text-stone">Necklace, earrings and more that belong together, boxed as one gift.</p>
              <ButtonLink href="/sets" className="mt-6">
                Shop {pieces(sets.length)}
              </ButtonLink>
            </div>
            <div aria-hidden className="grid grid-cols-2 gap-3">
              {sets.slice(0, 2).map((p) => (
                <Cover key={p.id} product={p} />
              ))}
            </div>
          </div>
        </section>
      )}

      <ProductRow eyebrow="Loved by our customers" title="Most gifted" items={bestsellers} />
    </div>
  );
}

function Tiles({ edits, covers, counts }: { edits: GiftEdit[]; covers: Map<string, CatalogProduct | undefined>; counts: Record<string, number> }) {
  return (
    <ul className={`grid grid-cols-2 gap-x-3 gap-y-8 md:gap-x-6 ${edits.length === 3 ? "md:grid-cols-3" : "md:grid-cols-4"}`}>
      {edits.map((e) => {
        const cover = covers.get(e.slug);
        return (
          <li key={e.slug}>
            <Link href={`/gifts/${e.slug}`} className="group block">
              <div aria-hidden className="relative aspect-[4/5] overflow-hidden">
                {cover && <Cover product={cover} />}
              </div>
              <p className="mt-3 font-display text-xl text-ink">{e.name}</p>
              <p className="text-xs text-stone">{pieces(counts[e.slug])}</p>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** A decorative picture of a piece: its first photo, or the line's drawing until photos arrive. */
function Cover({ product }: { product: CatalogProduct }) {
  const photo = product.photos?.[0];
  return photo ? (
    <ProductPhoto photo={photo} alt="" sizes="(min-width: 768px) 25vw, 50vw" className="aspect-[4/5] h-full w-full transition-transform duration-500 group-hover:scale-[1.02]" />
  ) : (
    <JewelPlaceholder shape={product.shape} line={product.line} label="" className="aspect-[4/5] h-full w-full" />
  );
}
