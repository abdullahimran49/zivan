import type { Metadata } from "next";
import { EditListing } from "@/components/listing/edit-listing";
import { getCollection } from "@/lib/catalog";

export const metadata: Metadata = {
  title: "New in",
  description: "The latest silver and fashion jewelry at ZIVAN. Cash on delivery across Pakistan.",
  alternates: { canonical: "/new" },
};

export default async function NewInPage() {
  const products = await getCollection("new-in", 200);
  return (
    <EditListing
      crumbs={[{ label: "Home", href: "/" }, { label: "New in" }]}
      title="New in"
      intro="The latest pieces from both lines, newest first."
      chipsLabel="Shop by line"
      chips={[
        { label: "New in", href: "/new", active: true },
        { label: "Silver Jewelry", href: "/silver", active: false },
        { label: "Fashion Jewelry", href: "/fashion", active: false },
      ]}
      products={products}
    />
  );
}
