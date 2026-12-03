import type { Metadata } from "next";
import Link from "next/link";
import { ProductEditor } from "@/components/admin/product-editor";
import { getCategoriesForEdit, latestSilverRate } from "@/lib/admin/products";
import { can } from "@/lib/staff/roles";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Add a piece" };

export default async function NewProductPage() {
  const staff = await requireStaff("catalog.edit");
  const [categories, rate] = await Promise.all([getCategoriesForEdit(), latestSilverRate()]);
  return (
    <>
      <Link href="/admin/products" className="text-sm text-stone underline underline-offset-4 hover:text-ink">All products</Link>
      <h1 className="mt-3 font-display text-3xl">Add a piece</h1>
      <p className="mt-2 text-sm text-stone">Save it as a draft first; then add photos. It stays off the shop until it is put live.</p>
      <div className="mt-8">
        <ProductEditor
          product={null}
          categories={categories}
          silverRatePerGram={rate?.ratePaisaPerGram ?? null}
          canPublish={can(staff.role, "catalog.publish")}
          canSeeCost={can(staff.role, "catalog.cost")}
          readOnly={false}
          shopHref={null}
        />
      </div>
    </>
  );
}
