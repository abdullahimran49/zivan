import { CategoryListing, categoryMetadata } from "@/components/listing/category-listing";

export const metadata = categoryMetadata("bracelets");

export default function Page() {
  return <CategoryListing slug="bracelets" />;
}
