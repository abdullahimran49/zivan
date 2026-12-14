import { syncWishlist } from "@/lib/account/accounts";
import { getAccount, refreshSessionCookie } from "@/lib/account/session";
import { createLimiter } from "@/lib/analytics/limiter";
import { clientKey } from "@/lib/client-key";
import { MAX_WISHLIST, parseSyncRequest } from "@/lib/wishlist";

/**
 * Keeps a signed-in shopper's wishlist on their account: merges this device's list in and answers
 * with the account's. Same-origin JSON only, capped and strictly checked; 401 when signed out.
 */

const MAX_BODY_BYTES = 2 * 64 * MAX_WISHLIST;
const perAddress = createLimiter({ limit: 60, windowMs: 60_000 });

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } });

export async function POST(request: Request) {
  // A form on another site cannot send JSON with our cookies, but check where it came from anyway.
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return json({ error: "Wrong origin" }, 403);
  if (!request.headers.get("content-type")?.startsWith("application/json")) return json({ error: "Send JSON" }, 415);
  if (Number(request.headers.get("content-length") ?? "0") > MAX_BODY_BYTES) return json({ error: "Too many pieces" }, 413);

  const address = await clientKey();
  if (address && !perAddress.take(address)) return json({ error: "Too many requests. Please wait a moment." }, 429);

  const account = await getAccount();
  if (!account) return json({ signedIn: false }, 401);

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return json({ error: "Too many pieces" }, 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "Not JSON" }, 400);
  }
  const parsed = parseSyncRequest(body);
  if (!parsed) return json({ error: "Unexpected request" }, 400);

  const items = await syncWishlist(account.id, parsed.ids, parsed.removed);
  await refreshSessionCookie(account);
  return json({ signedIn: true, items });
}
