import type { Metadata } from "next";
import { atLeastOne, PLACEHOLDER_SLUG } from "@/lib/static-params";
import { notFound } from "next/navigation";
import { ListingPage } from "@/components/listing/listing-page";
import { getCategories, getCategory } from "@/lib/catalog";
import { isLine, lines } from "@/lib/catalog-types";

export async function generateStaticParams() {
  const perLine = await Promise.all(
    (["silver", "fashion"] as const).map(async (line) => (await getCategories(line)).map((c) => ({ line, category: c.slug }))),
  );
  return atLeastOne(perLine.flat(), { line: "silver", category: PLACEHOLDER_SLUG });
}

export async function generateMetadata({ params }: PageProps<"/[line]/[category]">): Promise<Metadata> {
  const { line, category } = await params;
  if (!isLine(line)) return {};
  const cat = await getCategory(line, category);
  if (!cat) return {};
  return {
    title: `${lines[line].short} ${cat.name}`,
    description: `Shop ${lines[line].short.toLowerCase()} ${cat.name.toLowerCase()} at ZIVAN. ${cat.description} Cash on delivery across Pakistan.`,
    alternates: { canonical: `${lines[line].href}/${cat.slug}` },
  };
}

/**
 * Instant-navigation validation is off for this page on purpose: params are awaited outside any
 * Suspense so the whole page is in the static HTML (Lighthouse speed gate). Wrapping it would stream
 * the page and hold the content back on phones. Nothing else changes: it is still prerendered and prefetched.
 */
export const instant = false;

/** Params are awaited outside any Suspense: generateStaticParams lists every address, so the whole page is in the static HTML and shows at once. */
export default async function CategoryPage({ params }: PageProps<"/[line]/[category]">) {
  const { line, category } = await params;
  if (!isLine(line) || !(await getCategory(line, category))) notFound();
  return <ListingPage line={line} category={category} />;
}
