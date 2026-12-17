import { CategoryListing, categoryMetadata } from "@/components/listing/category-listing";

export const metadata = categoryMetadata("earrings");

export default function Page() {
  return <CategoryListing slug="earrings" />;
}
