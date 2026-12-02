import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ListingPage } from "@/components/listing/listing-page";
import { ListingSkeleton } from "@/components/ui/skeletons";
import { isLine, lines } from "@/lib/catalog-types";

export function generateStaticParams() {
  return [{ line: "silver" }, { line: "fashion" }];
}

export async function generateMetadata({ params }: PageProps<"/[line]">): Promise<Metadata> {
  const { line } = await params;
  if (!isLine(line)) return {};
  return { title: lines[line].name, description: `${lines[line].tagline}. Cash on delivery across Pakistan.`, alternates: { canonical: lines[line].href } };
}

export default function LinePage({ params }: PageProps<"/[line]">) {
  return (
    <Suspense fallback={<ListingSkeleton />}>
      <LineListing params={params} />
    </Suspense>
  );
}

async function LineListing({ params }: Pick<PageProps<"/[line]">, "params">) {
  const { line } = await params;
  if (!isLine(line)) notFound();
  return <ListingPage line={line} />;
}
