import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ListingPage } from "@/components/listing/listing-page";
import { isLine, lines } from "@/lib/catalog-types";

export function generateStaticParams() {
  return [{ line: "silver" }, { line: "fashion" }];
}

export async function generateMetadata({ params }: PageProps<"/[line]">): Promise<Metadata> {
  const { line } = await params;
  if (!isLine(line)) return {};
  return { title: lines[line].name, description: `${lines[line].tagline}. Cash on delivery across Pakistan.`, alternates: { canonical: lines[line].href } };
}

/**
 * Instant-navigation validation is off for this page on purpose: params are awaited outside any
 * Suspense so the whole page is in the static HTML (Lighthouse speed gate). Wrapping it would stream
 * the page and hold the content back on phones. Nothing else changes: it is still prerendered and prefetched.
 */
export const instant = false;

/** Params are awaited outside any Suspense: generateStaticParams lists every address, so the whole page is in the static HTML and shows at once. */
export default async function LinePage({ params }: PageProps<"/[line]">) {
  const { line } = await params;
  if (!isLine(line)) notFound();
  return <ListingPage line={line} />;
}
