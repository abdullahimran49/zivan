import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ListingPage } from "@/components/listing/listing-page";
import { ListingSkeleton } from "@/components/ui/skeletons";
import { getCategories, getCategory } from "@/lib/catalog";
import { isLine, lines } from "@/lib/catalog-types";

export async function generateStaticParams() {
  const perLine = await Promise.all(
    (["silver", "fashion"] as const).map(async (line) => (await getCategories(line)).map((c) => ({ line, category: c.slug }))),
  );
  return perLine.flat();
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

export default function CategoryPage({ params }: PageProps<"/[line]/[category]">) {
  return (
    <Suspense fallback={<ListingSkeleton />}>
      <CategoryListing params={params} />
    </Suspense>
  );
}

async function CategoryListing({ params }: Pick<PageProps<"/[line]/[category]">, "params">) {
  const { line, category } = await params;
  if (!isLine(line) || !(await getCategory(line, category))) notFound();
  return <ListingPage line={line} category={category} />;
}
