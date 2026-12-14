import Link from "next/link";
import { ListingView } from "@/components/listing/listing-view";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { ButtonLink } from "@/components/ui/button-link";
import type { CatalogProduct } from "@/lib/catalog-types";

type Crumb = { label: string; href?: string };
type Chip = { label: string; href: string; active: boolean };

/**
 * A listing that cuts across both lines: a gift edit, New in, or Sets. Same filters and sort as
 * the line listings; an empty edit points onward instead of showing an empty grid.
 */
export function EditListing({ crumbs, title, intro, chips, chipsLabel, products, label }: { crumbs: Crumb[]; title: string; intro: string; chips?: Chip[]; chipsLabel?: string; products: CatalogProduct[]; label?: string }) {
  return (
    <>
      <header className="bg-ivory">
        <div className="mx-auto max-w-[1440px] px-4 pb-8 pt-5 md:px-10 md:pb-12 md:pt-6">
          <Breadcrumbs items={crumbs} />
          {label && <p className="label mt-8 text-stone md:mt-12">{label}</p>}
          <h1 className={`${label ? "mt-3" : "mt-8 md:mt-12"} font-display text-4xl font-light text-ink md:text-6xl`}>{title}</h1>
          <p className="mt-3 max-w-lg text-sm leading-relaxed text-stone">{intro}</p>
        </div>
      </header>

      {chips && chips.length > 0 && (
        <nav aria-label={chipsLabel} className="border-b border-line">
          <ul className="mx-auto flex max-w-[1440px] gap-2 overflow-x-auto px-4 py-4 [scrollbar-width:none] md:px-10">
            {chips.map((c) => (
              <li key={c.href} className="shrink-0">
                <Link
                  href={c.href}
                  aria-current={c.active ? "page" : undefined}
                  className={`inline-flex min-h-10 items-center rounded-full border px-5 text-sm transition-colors ${c.active ? "border-ink bg-ink text-paper" : "border-line bg-paper text-ink hover:border-ink"}`}
                >
                  {c.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <section aria-label="Products" className="mx-auto max-w-[1440px] px-4 pb-20 pt-1 md:px-10 md:pb-28 lg:pt-10">
        {products.length > 0 ? (
          <ListingView products={products} />
        ) : (
          <div className="mt-6 bg-ivory px-6 py-16 text-center">
            <p className="font-display text-2xl text-ink">New pieces are on their way</p>
            <p className="mx-auto mt-2 max-w-md text-sm text-stone">Nothing is in this edit just now. Browse every gift, or message us and we will help you choose.</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <ButtonLink href="/gifts">All gifts</ButtonLink>
              <ButtonLink href="/contact" variant="outline">
                Ask us
              </ButtonLink>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
