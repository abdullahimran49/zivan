import { createLimiter } from "@/lib/analytics/limiter";
import { getLiveProductsByIds } from "@/lib/catalog";
import { clientKey } from "@/lib/client-key";
import { MAX_WISHLIST, parseIdsRequest } from "@/lib/wishlist";

/**
 * Fresh details for the pieces in a shopper's wishlist, which is kept in their browser. Read-only
 * and public (it returns only what product pages show), so it needs no sign-in. A POST keeps the
 * list out of URLs, logs and shared caches. The body is capped and strictly checked, each address
 * is limited, and nothing about the list is stored.
 */

const MAX_BODY_BYTES = 64 * MAX_WISHLIST;
const perAddress = createLimiter({ limit: 60, windowMs: 60_000 });

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } });

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return json({ error: "Send JSON" }, 415);
  if (Number(request.headers.get("content-length") ?? "0") > MAX_BODY_BYTES) return json({ error: "Too many pieces" }, 413);

  const address = await clientKey();
  if (address && !perAddress.take(address)) return json({ error: "Too many requests. Please wait a moment." }, 429);

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return json({ error: "Too many pieces" }, 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "Not JSON" }, 400);
  }
  const ids = parseIdsRequest(body);
  if (!ids) return json({ error: "Unexpected request" }, 400);

  const products = await getLiveProductsByIds(ids);
  const found = new Set(products.map((p) => p.id));
  return json({ products, unavailable: ids.filter((id) => !found.has(id)) });
}
