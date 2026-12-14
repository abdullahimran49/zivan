import "server-only";
import { db } from "@/lib/db";
import { orderToken } from "@/lib/orders";
import { normalisePkMobile } from "@/lib/pakistan";
import { MAX_WISHLIST, isProductId } from "@/lib/wishlist";
import { ACCOUNT_RULES, parseAddress, parseName, type AddressErrors } from "./rules";

/**
 * What a signed-in shopper can see and change. Every function takes the account id from the
 * session (never from the form), and every query is scoped to it, so one account can never read or
 * change another's orders, addresses or wishlist.
 */

export class AccountError extends Error {}

/** Orders placed while signed in, or claimed; newest first, each with its private order link. */
export async function accountOrders(accountId: string) {
  const rows = await db.order.findMany({
    where: { accountId },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { id: true, number: true, status: true, createdAt: true, totalMinor: true, items: { select: { name: true, quantity: true } } },
  });
  return rows.map((o) => ({ ...o, link: `/order/${encodeURIComponent(orderToken(o.id))}` }));
}

export const CLAIM_NOT_FOUND = "We could not find an order with that number and mobile number. Check both and try again.";

/**
 * Adds an order placed without signing in, proved by its number and the mobile it was placed
 * with (what Track order asks for). An order already in another account stays there, with the same
 * answer as a wrong number, so nobody learns which orders belong to an account.
 */
export async function claimOrder(accountId: string, number: number, rawPhone: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const phone = normalisePkMobile(rawPhone);
  if (!phone) return { ok: false, error: "Enter the mobile number you ordered with, for example 0300 1234567." };
  const order = await db.order.findUnique({ where: { number }, select: { id: true, shipPhone: true, accountId: true } });
  if (!order || order.shipPhone !== phone) return { ok: false, error: CLAIM_NOT_FOUND };
  if (order.accountId === accountId) return { ok: true };
  if (order.accountId) return { ok: false, error: CLAIM_NOT_FOUND };
  const claimed = await db.order.updateMany({ where: { id: order.id, accountId: null }, data: { accountId } });
  return claimed.count === 1 ? { ok: true } : { ok: false, error: CLAIM_NOT_FOUND };
}

/* ------------------------------------------------------------ addresses */

export function accountAddresses(accountId: string) {
  return db.shopperAddress.findMany({ where: { accountId }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] });
}

export type AddressResult = { ok: true } | { ok: false; errors?: AddressErrors; error?: string };

/** Adds an address, or changes one of this account's own. The first address becomes the default. */
export async function saveAddress(accountId: string, id: string | null, raw: Record<string, unknown>, makeDefault: boolean): Promise<AddressResult> {
  const parsed = parseAddress(raw);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  return db.$transaction(async (tx) => {
    // The account row is locked so two tabs cannot both add the 11th address or two defaults.
    await tx.$queryRaw`SELECT "id" FROM "ShopperAccount" WHERE "id" = ${accountId} FOR UPDATE`;
    const count = await tx.shopperAddress.count({ where: { accountId } });
    if (id) {
      const own = await tx.shopperAddress.findFirst({ where: { id, accountId }, select: { id: true } });
      if (!own) return { ok: false as const, error: "This address no longer exists." };
    } else if (count >= ACCOUNT_RULES.maxAddresses) {
      return { ok: false as const, error: `You can save up to ${ACCOUNT_RULES.maxAddresses} addresses. Remove one first.` };
    }
    const isDefault = makeDefault || count === 0 || (id !== null && count === 1);
    if (isDefault) await tx.shopperAddress.updateMany({ where: { accountId, isDefault: true }, data: { isDefault: false } });
    if (id) await tx.shopperAddress.update({ where: { id }, data: { ...parsed.address, ...(isDefault ? { isDefault: true } : {}) } });
    else await tx.shopperAddress.create({ data: { ...parsed.address, accountId, isDefault } });
    return { ok: true as const };
  });
}

/** Removes one of this account's addresses; if it was the default, the oldest left takes over. */
export async function deleteAddress(accountId: string, id: string) {
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "ShopperAccount" WHERE "id" = ${accountId} FOR UPDATE`;
    const gone = await tx.shopperAddress.deleteMany({ where: { id, accountId } });
    if (gone.count === 0) return;
    if ((await tx.shopperAddress.count({ where: { accountId, isDefault: true } })) === 0) {
      const next = await tx.shopperAddress.findFirst({ where: { accountId }, orderBy: { createdAt: "asc" }, select: { id: true } });
      if (next) await tx.shopperAddress.update({ where: { id: next.id }, data: { isDefault: true } });
    }
  });
}

/* -------------------------------------------------------------- details */

export async function saveDetails(accountId: string, raw: { name: unknown; phone: unknown }): Promise<{ ok: true } | { ok: false; errors: { name?: string; phone?: string } }> {
  const name = parseName(raw.name);
  const typed = typeof raw.phone === "string" ? raw.phone.trim().slice(0, 30) : "";
  const phone = typed ? normalisePkMobile(typed) : null;
  const errors: { name?: string; phone?: string } = {};
  if (!name.ok) errors.name = name.error;
  if (typed && !phone) errors.phone = "Enter a Pakistani mobile number, like 0300 1234567, or leave it empty.";
  if (!name.ok || errors.phone) return { ok: false, errors };
  await db.shopperAccount.update({ where: { id: accountId }, data: { name: name.name, phone } });
  return { ok: true };
}

/** What checkout fills in for a signed-in shopper. */
export async function checkoutDetails(accountId: string) {
  const account = await db.shopperAccount.findUnique({
    where: { id: accountId },
    select: { email: true, name: true, phone: true, addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }], take: 1 } },
  });
  if (!account) return null;
  const a = account.addresses[0];
  return { email: account.email, name: a?.name ?? account.name ?? "", phone: a?.phone ?? account.phone ?? "", line1: a?.line1 ?? "", area: a?.area ?? "", city: a?.city ?? "" };
}

/**
 * Deletes the account: sessions, addresses and wishlist go with it. Orders stay with the shop (they
 * are the shop's records, and the customer's own phone still opens them through Track order); they
 * simply stop belonging to an account.
 */
export async function deleteAccount(accountId: string) {
  await db.$transaction([
    db.order.updateMany({ where: { accountId }, data: { accountId: null } }),
    db.shopperAccount.delete({ where: { id: accountId } }),
  ]);
}

/* ------------------------------------------------------------- wishlist */

/**
 * Applies one device's changes since its last sync (pieces added, pieces removed) to the account's
 * wishlist and returns the result, newest first. Only real products are kept.
 */
export async function syncWishlist(accountId: string, device: string[], removed: string[]) {
  const add = [...new Set(device.filter(isProductId))].slice(0, MAX_WISHLIST);
  const drop = [...new Set(removed.filter(isProductId))].slice(0, MAX_WISHLIST);
  return db.$transaction(async (tx) => {
    if (drop.length) await tx.wishlistItem.deleteMany({ where: { accountId, productId: { in: drop } } });
    if (add.length) {
      const real = await tx.product.findMany({ where: { id: { in: add } }, select: { id: true } });
      await tx.wishlistItem.createMany({ data: real.map((p) => ({ accountId, productId: p.id })), skipDuplicates: true });
    }
    const items = await tx.wishlistItem.findMany({ where: { accountId }, orderBy: { createdAt: "desc" }, select: { productId: true, createdAt: true } });
    // Over the limit (a long-lived account): the oldest go.
    if (items.length > MAX_WISHLIST) {
      await tx.wishlistItem.deleteMany({ where: { accountId, productId: { in: items.slice(MAX_WISHLIST).map((i) => i.productId) } } });
    }
    return items.slice(0, MAX_WISHLIST).map((i) => ({ productId: i.productId, addedAt: i.createdAt.getTime() }));
  });
}
