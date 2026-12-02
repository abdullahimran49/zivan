import { ProductCard } from "@/components/product/product-card";
import { SectionHeading } from "@/components/ui/section-heading";
import type { CatalogProduct } from "@/lib/catalog-types";

/** Four products: a swipeable row on mobile, a four-column grid from md up. Renders nothing when empty. */
export function ProductRow({ eyebrow, title, href, items }: { eyebrow: string; title: string; href?: string; items: CatalogProduct[] }) {
  if (items.length === 0) return null;
  return (
    <section className="mx-auto max-w-[1440px] px-4 pt-16 md:px-10 md:pt-24">
      <SectionHeading eyebrow={eyebrow} title={title} href={href} />
      <ul className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pb-2 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-4 md:gap-6 md:overflow-visible md:px-0">
        {items.slice(0, 4).map((p) => (
          <li key={p.slug} className="w-[68%] shrink-0 snap-start sm:w-[44%] md:w-auto">
            <ProductCard product={p} />
          </li>
        ))}
      </ul>
    </section>
  );
}
