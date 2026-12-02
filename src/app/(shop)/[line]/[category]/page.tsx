import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ListingPage } from "@/components/listing/listing-page";
import { ListingSkeleton } from "@/components/ui/skeletons";
import { categories, categoryBySlug, isLine, lines } from "@/lib/catalog-sample";

export function generateStaticParams() {
  return (["silver", "fashion"] as const).flatMap((line) => categories.map((c) => ({ line, category: c.slug })));
}

export async function generateMetadata({ params }: PageProps<"/[line]/[category]">): Promise<Metadata> {
  const { line, category } = await params;
  const cat = categoryBySlug(category);
  if (!isLine(line) || !cat) return {};
  return {
    title: `${lines[line].short} ${cat.name}`,
    description: `Shop ${lines[line].short.toLowerCase()} ${cat.name.toLowerCase()} at ZIVAN. Cash on delivery across Pakistan.`,
  };
}

export default function CategoryPage({ params }: PageProps<"/[line]/[category]">) {
  return (
    <Suspense fallback={<ListingSkeleton />}>
      <CategoryListing params={params} />
    </Suspense>
  );
}

async function CategoryListing({ params }: Pick<PageProps<"/[line]/[category]">, "params">) {
  const { line, category } = await params;
  if (!isLine(line) || !categoryBySlug(category)) notFound();
  return <ListingPage line={line} category={category} />;
}
