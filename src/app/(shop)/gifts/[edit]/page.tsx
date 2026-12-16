import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EditListing } from "@/components/listing/edit-listing";
import { getGiftPieces } from "@/lib/catalog";
import { GIFT_EDITS, giftEdit, giftEditsIn } from "@/lib/gifts";

export function generateStaticParams() {
  return GIFT_EDITS.map((e) => ({ edit: e.slug }));
}

export async function generateMetadata({ params }: PageProps<"/gifts/[edit]">): Promise<Metadata> {
  const edit = giftEdit((await params).edit);
  if (!edit) return {};
  return { title: edit.title, description: `${edit.intro} Free gift wrap and cash on delivery across Pakistan.`, alternates: { canonical: `/gifts/${edit.slug}` } };
}

/**
 * Instant-navigation validation is off for this page on purpose: params are awaited outside any
 * Suspense so the whole page is in the static HTML (Lighthouse speed gate). Wrapping it would stream
 * the page and hold the content back on phones. Nothing else changes: it is still prerendered and prefetched.
 */
export const instant = false;

export default async function GiftEditPage({ params }: PageProps<"/gifts/[edit]">) {
  // Every edit is prerendered; any other slug is a real 404, decided before anything streams.
  const edit = giftEdit((await params).edit);
  if (!edit) notFound();
  const products = (await getGiftPieces(edit.slug)) ?? [];
  const siblings = giftEditsIn(edit.group);

  return (
    <EditListing
      crumbs={[{ label: "Home", href: "/" }, { label: "Gifts", href: "/gifts" }, { label: edit.name }]}
      label="The gift edit"
      title={edit.title}
      intro={edit.intro}
      chipsLabel={edit.group === "price" ? "Gifts by price" : edit.group === "occasion" ? "Gifts by occasion" : "Gifts by recipient"}
      chips={[{ label: "All gifts", href: "/gifts", active: false }, ...siblings.map((s) => ({ label: s.name, href: `/gifts/${s.slug}`, active: s.slug === edit.slug }))]}
      products={products}
    />
  );
}
