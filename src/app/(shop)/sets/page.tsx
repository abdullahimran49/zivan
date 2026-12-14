import type { Metadata } from "next";
import { EditListing } from "@/components/listing/edit-listing";
import { getSets } from "@/lib/catalog";

export const metadata: Metadata = {
  title: "Sets",
  description: "Matching jewelry sets in sterling silver and gold tones, boxed and ready to give.",
  alternates: { canonical: "/sets" },
};

export default async function SetsPage() {
  const products = await getSets();
  return (
    <EditListing
      crumbs={[{ label: "Home", href: "/" }, { label: "Sets" }]}
      title="Sets"
      intro="Matching pieces from both lines, boxed and ready to give."
      chipsLabel="Sets by line"
      chips={[
        { label: "All sets", href: "/sets", active: true },
        { label: "Silver sets", href: "/silver/sets", active: false },
        { label: "Fashion sets", href: "/fashion/sets", active: false },
      ]}
      products={products}
    />
  );
}
