import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { cacheLife, cacheTag } from "next/cache";
import { CATALOG_TAG } from "./catalog";
import { parseRule, matchesRule, type CollectionRule } from "./collections";
import { db } from "./db";
import { DISCOUNT_LIMITS, isCode, normaliseCode, unavailableReason, type DiscountKind, type ShopperDiscount } from "./discounts";
import type { PricedLine } from "./orders";

/**
 * Which discounts a bag may use right now: every automatic sale that is on, plus the code the
 * shopper typed if it can be used. Runs for the checkout's quote and again inside the order's
 * transaction (with the code's row locked, so use limits hold when orders arrive at once).
 */

type Tx = Prisma.TransactionClient;

const select = {
  id: true,
  name: true,
  code: true,
  kind: true,
  value: true,
  line: true,
  collectionId: true,
  minSubtotalMinor: true,
  maxDiscountMinor: true,
  minQuantity: true,
  firstOrderOnly: true,
  oncePerCustomer: true,
  startsAt: true,
  endsAt: true,
  usageLimit: true,
  isActive: true,
  archivedAt: true,
} as const;
type Row = Prisma.DiscountGetPayload<{ select: typeof select }>;

/** Orders that used a discount, cancelled orders aside (their use is given back). */
export const usedCount = (tx: Tx | typeof db, discountId: string, phone?: string) =>
  tx.discountRedemption.count({ where: { discountId, ...(phone ? { phone } : {}), order: { status: { not: "CANCELLED" } } } });

/** Whether a mobile number has ordered before (cancelled orders do not count), for first-order offers. */
export const hasOrdered = async (tx: Tx | typeof db, phone: string) => (await tx.order.count({ where: { shipPhone: phone, status: { not: "CANCELLED" } } })) > 0;

/** Which of the bag's pieces a discount covers. */
async function covers(tx: Tx | typeof db, d: Row, lines: PricedLine[]): Promise<string[]> {
  if (d.line) return lines.filter((l) => l.line === (d.line === "SILVER" ? "silver" : "fashion")).map((l) => l.variantId);
  if (!d.collectionId) return lines.map((l) => l.variantId);
  const c = await tx.collection.findUnique({ where: { id: d.collectionId }, select: { kind: true, rule: true } });
  if (!c) return [];
  if (c.kind === "RULE") {
    const rule = parseRule(c.rule);
    return rule ? lines.filter((l) => matchesRule(rule, { line: l.line, category: l.category, priceMinor: l.priceMinor, stock: l.available })).map((l) => l.variantId) : [];
  }
  const inIt = new Set(
    (await tx.collectionProduct.findMany({ where: { collectionId: d.collectionId, productId: { in: lines.map((l) => l.productId) } }, select: { productId: true } })).map((p) => p.productId),
  );
  return lines.filter((l) => inIt.has(l.productId)).map((l) => l.variantId);
}

const toShopper = async (tx: Tx | typeof db, d: Row, lines: PricedLine[]): Promise<ShopperDiscount> => ({
  id: d.id,
  name: d.name,
  code: d.code,
  kind: d.kind as DiscountKind,
  value: d.value,
  minSubtotalMinor: d.minSubtotalMinor,
  minQuantity: d.minQuantity,
  maxDiscountMinor: d.maxDiscountMinor,
  covers: await covers(tx, d, lines),
});

/**
 * The discounts for a bag. `code` is what the shopper typed (any case); `phone` (E.164) once known,
 * for first-order and once-per-customer codes. `lockCode` locks the code's row for the rest of the
 * transaction, so two orders cannot both take the last use.
 */
export async function discountsFor(
  tx: Tx | typeof db,
  lines: PricedLine[],
  opts: { code?: string | null; phone?: string | null; now?: Date; lockCode?: boolean } = {},
): Promise<{ discounts: ShopperDiscount[]; codeError: string | null; code: string | null }> {
  const now = opts.now ?? new Date();
  const automatic = await tx.discount.findMany({
    where: {
      code: null,
      isActive: true,
      archivedAt: null,
      AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }],
    },
    select,
    orderBy: { createdAt: "asc" },
    take: DISCOUNT_LIMITS.maxAutomatic, // never more are switched on (admin/discounts.ts)
  });
  const discounts = await Promise.all(automatic.map((d) => toShopper(tx, d, lines)));

  const typed = opts.code ? normaliseCode(opts.code) : "";
  if (!typed) return { discounts, codeError: null, code: null };
  if (!isCode(typed)) return { discounts, codeError: "We do not recognise that code. Check it and try again.", code: null };

  let row = await tx.discount.findUnique({ where: { code: typed }, select });
  if (row && opts.lockCode) {
    await tx.$queryRaw`SELECT id FROM "Discount" WHERE id = ${row.id} FOR UPDATE`;
    row = await tx.discount.findUnique({ where: { id: row.id }, select }); // as it is now that it is locked
  }
  if (!row) return { discounts, codeError: "We do not recognise that code. Check it and try again.", code: null };

  const customer = opts.phone ? { hasOrdered: await hasOrdered(tx, opts.phone), usedThis: row.oncePerCustomer ? (await usedCount(tx, row.id, opts.phone)) > 0 : false } : undefined;
  const reason = unavailableReason(row, now, row.usageLimit != null ? await usedCount(tx, row.id) : 0, customer);
  if (reason) return { discounts, codeError: reason, code: null };
  return { discounts: [...discounts, await toShopper(tx, row, lines)], codeError: null, code: row.code };
}

// ─── Automatic sales on product pages ────────────────────────────────────────

/** Cache tag for what the shop shows of discounts; every discount write calls updateTag with it. */
export const DISCOUNTS_TAG = "discounts";

export type SaleNote = {
  name: string;
  kind: DiscountKind;
  value: number;
  minQuantity: number | null;
  minSubtotalMinor: number | null;
  maxDiscountMinor: number | null;
  startsAt: number | null;
  endsAt: number | null;
  line: "SILVER" | "FASHION" | null;
  collection: { rule: CollectionRule | null; productIds: string[] | null } | null;
};

/**
 * Automatic sales that are on or coming, for product pages. Cached (tags: discounts, and the
 * catalog, since collections decide what a sale covers); dates are checked by the caller at
 * request time, so a sale starts and ends on the minute without a refresh.
 */
export async function getAutomaticSales(): Promise<SaleNote[]> {
  "use cache";
  cacheTag(DISCOUNTS_TAG, CATALOG_TAG);
  cacheLife("hours");
  const rows = await db.discount.findMany({
    where: { code: null, isActive: true, archivedAt: null },
    orderBy: { createdAt: "asc" },
    take: DISCOUNT_LIMITS.maxAutomatic, // never more are switched on (admin/discounts.ts)
    select: {
      ...select,
      collection: { select: { kind: true, rule: true, products: { select: { productId: true }, take: 2000 } } },
    },
  });
  return rows.map((d) => ({
    name: d.name,
    kind: d.kind as DiscountKind,
    value: d.value,
    minQuantity: d.minQuantity,
    minSubtotalMinor: d.minSubtotalMinor,
    maxDiscountMinor: d.maxDiscountMinor,
    startsAt: d.startsAt?.getTime() ?? null,
    endsAt: d.endsAt?.getTime() ?? null,
    line: d.line,
    collection: d.collection
      ? d.collection.kind === "RULE"
        ? { rule: parseRule(d.collection.rule), productIds: null }
        : { rule: null, productIds: d.collection.products.map((p) => p.productId) }
      : null,
  }));
}

/** The sales on now that cover a piece. */
export function salesFor(
  sales: SaleNote[],
  piece: { id: string; line: "silver" | "fashion"; category: string; priceMinor: number; stock: number },
  now = Date.now(),
): SaleNote[] {
  return sales.filter((s) => {
    if ((s.startsAt != null && s.startsAt > now) || (s.endsAt != null && s.endsAt <= now)) return false;
    if (s.kind === "FREE_SHIPPING") return !s.line && !s.collection;
    if (s.line) return piece.line === (s.line === "SILVER" ? "silver" : "fashion");
    if (!s.collection) return true;
    if (s.collection.productIds) return s.collection.productIds.includes(piece.id);
    return s.collection.rule ? matchesRule(s.collection.rule, piece) : false;
  });
}
