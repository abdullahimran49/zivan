import { getMenuCollections } from "@/lib/catalog";

/**
 * The header menu's featured collections. Kept out of the shop layout on purpose: catalog data in
 * the layout would tie every page's prerendered shell to the catalog tag, so each catalog edit
 * would re-render every page in the background. Public, read-only, names and addresses only.
 */
export async function GET() {
  return Response.json(await getMenuCollections(), {
    headers: { "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=600", "X-Robots-Tag": "noindex" },
  });
}
