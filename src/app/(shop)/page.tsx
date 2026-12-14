import type { Metadata } from "next";
import { HomeView } from "@/components/home/home-view";
import { getHomeContent, homeRows } from "@/lib/home-content";

// Title and description come from the root layout. One address for the home page, whatever is appended (?utm_source=...).
export const metadata: Metadata = { alternates: { canonical: "/" } };

export default async function HomePage() {
  const content = await getHomeContent();
  return <HomeView content={content} rows={await homeRows(content)} />;
}
