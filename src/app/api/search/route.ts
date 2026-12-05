import { getPopularSearches, suggestProducts } from "@/lib/catalog";
import { createLimiter } from "@/lib/analytics/limiter";
import { clientKey } from "@/lib/client-key";
import { MAX_QUERY_CHARS, normalise } from "@/lib/search";

/**
 * Results while typing in the header search. Public and read-only: it returns only what live
 * product pages already show. Queries are capped and normalised before they reach the cached
 * search, and each address is limited, so a script cannot use it to load the server. Nothing about
 * the query is stored or logged.
 */

// Typing fires about one request per word pause; 90 a minute is generous for a person.
const perAddress = createLimiter({ limit: 90, windowMs: 60_000 });

const json = (body: unknown, status = 200, cache = "no-store") =>
  Response.json(body, { status, headers: { "Cache-Control": cache, "X-Robots-Tag": "noindex" } });

export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("q") ?? "";
  if (raw.length > MAX_QUERY_CHARS * 4) return json({ error: "Query too long" }, 414);
  const query = normalise(raw.slice(0, MAX_QUERY_CHARS));
  // Nothing typed yet: the panel shows popular searches instead.
  if (!query) return json({ items: [], total: 0, popular: await getPopularSearches() }, 200, "public, max-age=0, s-maxage=300, stale-while-revalidate=600");

  const address = await clientKey();
  if (address && !perAddress.take(address)) return json({ error: "Too many searches. Please wait a moment." }, 429);

  // Shared caches may keep a result briefly; the catalog itself refreshes on every edit.
  return json(await suggestProducts(query), 200, "public, max-age=0, s-maxage=30, stale-while-revalidate=60");
}
