import { CategoryListing, categoryMetadata } from "@/components/listing/category-listing";

export const metadata = categoryMetadata("anklets");

export default function Page() {
  return <CategoryListing slug="anklets" />;
}
