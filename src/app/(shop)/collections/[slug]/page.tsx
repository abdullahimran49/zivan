import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EditListing } from "@/components/listing/edit-listing";
import { ListingSkeleton } from "@/components/ui/skeletons";
import { getCollectionListing, getCollectionSlugs, getMenuCollections } from "@/lib/catalog";
import { lines } from "@/lib/catalog-types";

export async function generateStaticParams() {
  return (await getCollectionSlugs()).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/collections/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const c = await getCollectionListing(slug);
  if (!c) return {};
  return {
    title: c.name,
    description: c.description || `${c.name} at ZIVAN: silver and fashion jewelry with cash on delivery across Pakistan.`,
    alternates: { canonical: `/collections/${c.slug}` },
  };
}

export default function CollectionPage({ params }: PageProps<"/collections/[slug]">) {
  return (
    <Suspense fallback={<ListingSkeleton />}>
      <CollectionListing params={params} />
    </Suspense>
  );
}

async function CollectionListing({ params }: Pick<PageProps<"/collections/[slug]">, "params">) {
  const { slug } = await params;
  const [c, menu] = await Promise.all([getCollectionListing(slug), getMenuCollections()]);
  if (!c) notFound();
  // Other featured collections of the same line (or both lines) to move between.
  const siblings = c.line ? menu[c.line] : [...new Map([...menu.silver, ...menu.fashion].map((m) => [m.slug, m])).values()];
  const chips = siblings.some((s) => s.slug === c.slug) ? siblings : [];
  return (
    <EditListing
      crumbs={[{ label: "Home", href: "/" }, ...(c.line ? [{ label: lines[c.line].name, href: lines[c.line].href }] : []), { label: c.name }]}
      label="Collection"
      title={c.name}
      intro={c.description}
      chipsLabel="Other collections"
      chips={chips.map((s) => ({ label: s.name, href: `/collections/${s.slug}`, active: s.slug === c.slug }))}
      products={c.products}
    />
  );
}
