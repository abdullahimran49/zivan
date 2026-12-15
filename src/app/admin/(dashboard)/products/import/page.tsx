import type { Metadata } from "next";
import Link from "next/link";
import { BulkImportForm } from "@/components/admin/bulk-import-form";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Import pieces" };

/** Bulk upload (plan v2, v1.1): many pieces from one spreadsheet, with their photos. */
export default async function ImportPage() {
  await requireStaff("catalog.edit");
  return (
    <>
      <Link href="/admin/products" className="label text-stone hover:text-ink">
        ← Products
      </Link>
      <h1 className="mt-4 font-display text-3xl">Import pieces</h1>
      <p className="mt-2 max-w-2xl text-sm text-stone">Add many pieces at once from a spreadsheet, with their photos. They arrive as drafts for you to check before they go live.</p>
      <div className="mt-10">
        <BulkImportForm />
      </div>
    </>
  );
}
