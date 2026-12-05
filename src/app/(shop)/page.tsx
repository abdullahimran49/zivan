import { HomeView } from "@/components/home/home-view";
import { getHomeContent, homeRows } from "@/lib/home-content";

export default async function HomePage() {
  const content = await getHomeContent();
  return <HomeView content={content} rows={await homeRows(content)} />;
}
