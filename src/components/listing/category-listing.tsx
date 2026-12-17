import type { Metadata } from "next";
import { EditListing } from "@/components/listing/edit-listing";
import { getCategoryPieces } from "@/lib/catalog";
import { categories } from "@/lib/catalog-types";

/**
 * A category across both lines (`/rings`, `/sets`…), where the home page's "Shop by category" tiles
 * lead. Each address is its own small page file, since `/[line]` already takes the single-word
 * addresses; these fixed pages win over it.
 */
export const BOTH_LINE_CATEGORIES = {
  rings: { intro: "Rings from both lines: sterling silver bands and gold-plated stacks.", description: "Rings in 925 sterling silver and gold-plated fashion styles, with cash on delivery across Pakistan." },
  necklaces: { intro: "Chains and pendants from both lines.", description: "Necklaces and pendants in 925 sterling silver and gold-plated fashion styles, with cash on delivery across Pakistan." },
  earrings: { intro: "Studs, hoops and jhumkas from both lines.", description: "Earrings, hoops and jhumkas in 925 sterling silver and gold-plated fashion styles, with cash on delivery across Pakistan." },
  bracelets: { intro: "Bracelets, cuffs and karas from both lines.", description: "Bracelets, cuffs and karas in 925 sterling silver and gold-plated fashion styles, with cash on delivery across Pakistan." },
  anklets: { intro: "Anklets and payals from both lines.", description: "Anklets and payals in 925 sterling silver and gold-plated fashion styles, with cash on delivery across Pakistan." },
  sets: { intro: "Matching pieces from both lines, boxed and ready to give.", description: "Matching jewelry sets in sterling silver and gold tones, boxed and ready to give." },
} as const;

export type BothLineCategory = keyof typeof BOTH_LINE_CATEGORIES;

const nameOf = (slug: BothLineCategory) => categories.find((c) => c.slug === slug)?.name ?? slug;

export function categoryMetadata(slug: BothLineCategory): Metadata {
  return { title: nameOf(slug), description: BOTH_LINE_CATEGORIES[slug].description, alternates: { canonical: `/${slug}` } };
}

export async function CategoryListing({ slug }: { slug: BothLineCategory }) {
  const products = await getCategoryPieces(slug);
  const name = nameOf(slug);
  const lower = name.toLowerCase();
  return (
    <EditListing
      crumbs={[{ label: "Home", href: "/" }, { label: name }]}
      title={name}
      intro={BOTH_LINE_CATEGORIES[slug].intro}
      chipsLabel={`${name} by line`}
      chips={[
        { label: `All ${lower}`, href: `/${slug}`, active: true },
        { label: `Silver ${lower}`, href: `/silver/${slug}`, active: false },
        { label: `Fashion ${lower}`, href: `/fashion/${slug}`, active: false },
      ]}
      products={products}
    />
  );
}
