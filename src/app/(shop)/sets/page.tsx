import { CategoryListing, categoryMetadata } from "@/components/listing/category-listing";

export const metadata = categoryMetadata("sets");

export default function Page() {
  return <CategoryListing slug="sets" />;
}
