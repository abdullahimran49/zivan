import { CategoryListing, categoryMetadata } from "@/components/listing/category-listing";

export const metadata = categoryMetadata("rings");

export default function Page() {
  return <CategoryListing slug="rings" />;
}
