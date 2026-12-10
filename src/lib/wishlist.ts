/**
 * The wishlist (plan v2: "Works without sign-in (saved on the device), syncs after sign-in").
 * It is a list of product ids kept in the shopper's browser, newest first. Names, prices and stock
 * are always read fresh from the catalog when the list is shown, so a saved piece never shows an
 * old price. Pure, so the rules are tested without a browser.
 */

/** Most pieces one wishlist keeps; saving another drops the oldest. */
export const MAX_WISHLIST = 100;

export type WishlistItem = { productId: string; addedAt: number };
export type Wishlist = { items: WishlistItem[] };

export const emptyWishlist: Wishlist = { items: [] };

/** Product ids are cuids. Anything else read back from storage or sent to the server is dropped. */
export const isProductId = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9]{10,40}$/.test(v);

export const isSaved = (list: Wishlist, productId: string) => list.items.some((i) => i.productId === productId);

/** Saves a piece at the top of the list, or removes it if it is already saved. */
export function toggleSaved(list: Wishlist, productId: string, now = Date.now()): Wishlist {
  if (!isProductId(productId)) return list;
  if (isSaved(list, productId)) return removeSaved(list, productId);
  return { items: [{ productId, addedAt: now }, ...list.items].slice(0, MAX_WISHLIST) };
}

export function removeSaved(list: Wishlist, productId: string): Wishlist {
  return { items: list.items.filter((i) => i.productId !== productId) };
}

export function removeAll(list: Wishlist, productIds: Iterable<string>): Wishlist {
  const gone = new Set(productIds);
  return { items: list.items.filter((i) => !gone.has(i.productId)) };
}

/** Reads a stored wishlist defensively: malformed entries and repeats are dropped, never trusted. */
export function parseWishlist(raw: string | null): Wishlist {
  if (!raw) return emptyWishlist;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return emptyWishlist;
  }
  const items = (data as { items?: unknown })?.items;
  if (!Array.isArray(items)) return emptyWishlist;
  const seen = new Set<string>();
  const clean: WishlistItem[] = [];
  for (const item of items) {
    const { productId, addedAt } = (item ?? {}) as Record<string, unknown>;
    if (!isProductId(productId) || seen.has(productId)) continue;
    if (typeof addedAt !== "number" || !Number.isFinite(addedAt)) continue;
    seen.add(productId);
    clean.push({ productId, addedAt });
    if (clean.length === MAX_WISHLIST) break;
  }
  return { items: clean };
}

/**
 * What the wishlist endpoint accepts: `{ ids: string[] }` with valid, distinct ids, at most
 * MAX_WISHLIST. Null for anything else.
 */
export function parseIdsRequest(body: unknown): string[] | null {
  const ids = (body as { ids?: unknown })?.ids;
  if (!Array.isArray(ids) || ids.length > MAX_WISHLIST || !ids.every(isProductId)) return null;
  return [...new Set(ids)];
}

/**
 * What the account sync accepts: `{ ids, removed }`, each like parseIdsRequest: pieces added to and
 * taken off this device's list since its last sync (before its first sync, `ids` is the whole list).
 */
export function parseSyncRequest(body: unknown): { ids: string[]; removed: string[] } | null {
  const ids = parseIdsRequest(body);
  const removed = parseIdsRequest({ ids: (body as { removed?: unknown })?.removed ?? [] });
  if (!ids || !removed) return null;
  const keys = Object.keys(body as object);
  if (keys.some((k) => k !== "ids" && k !== "removed")) return null;
  return { ids, removed };
}

/** Replaces the device's list with the account's (the server already merged the two). */
export function fromAccount(items: { productId: string; addedAt: number }[]): Wishlist {
  return parseWishlist(JSON.stringify({ items }));
}
