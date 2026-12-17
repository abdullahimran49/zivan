import { CategoryListing, categoryMetadata } from "@/components/listing/category-listing";

export const metadata = categoryMetadata("necklaces");

export default function Page() {
  return <CategoryListing slug="necklaces" />;
}
