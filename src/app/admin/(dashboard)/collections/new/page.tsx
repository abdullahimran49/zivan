import type { Metadata } from "next";
import Link from "next/link";
import { CollectionEditor } from "@/components/admin/collection-forms";
import { categoriesForRules } from "@/lib/admin/collections";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "New collection" };

export default async function NewCollectionPage() {
  await requireStaff("catalog.collections");
  const categories = await categoriesForRules();
  return (
    <>
      <Link href="/admin/collections" className="text-sm text-stone underline underline-offset-4 hover:text-ink">All collections</Link>
      <h1 className="mt-3 font-display text-3xl">New collection</h1>
      <div className="mt-8 max-w-2xl">
        <CollectionEditor categories={categories} />
      </div>
    </>
  );
}
