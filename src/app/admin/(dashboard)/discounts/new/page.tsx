import type { Metadata } from "next";
import Link from "next/link";
import { DiscountEditor } from "@/components/admin/discount-forms";
import { collectionsForDiscounts } from "@/lib/admin/discounts";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "New discount" };

export default async function NewDiscountPage() {
  await requireStaff("discounts.manage");
  const collections = await collectionsForDiscounts();
  return (
    <>
      <Link href="/admin/discounts" className="text-sm text-stone underline underline-offset-4 hover:text-ink">All discounts</Link>
      <h1 className="mt-3 font-display text-3xl">New discount</h1>
      <div className="mt-8 max-w-2xl">
        <DiscountEditor collections={collections} />
      </div>
    </>
  );
}
