import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { DISCOUNT_LIMITS, type DiscountInput } from "@/lib/discounts";
import { audit } from "@/lib/staff/audit";
import type { Staff } from "@/lib/staff/session";
import type { DiscountFields } from "./discount-input";

/**
 * Admin writes to discounts. Each change locks the discount's row, checks, writes and records its
 * audit entry in one transaction; orders lock the same row when they use a code, so an edit never
 * lands halfway through a checkout. Callers check the session with requireStaff("discounts.manage").
 *
 * A discount that orders have used is never deleted (their records point at it): it is archived.
 */

export class DiscountError extends Error {
  constructor(
    message: string,
    readonly fields: DiscountFields = {},
  ) {
    super(message);
  }
}

type Tx = Prisma.TransactionClient;
const TX = { maxWait: 10_000, timeout: 20_000 };

async function lock(tx: Tx, id: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Discount" WHERE id = ${id} FOR UPDATE`;
  if (!rows[0]) throw new DiscountError("This discount no longer exists.");
  return tx.discount.findUniqueOrThrow({ where: { id } });
}

const data = (input: DiscountInput) => ({
  name: input.name,
  code: input.code,
  kind: input.kind,
  value: input.value,
  line: input.line,
  collectionId: input.collectionId,
  minSubtotalMinor: input.minSubtotalMinor,
  maxDiscountMinor: input.maxDiscountMinor,
  minQuantity: input.minQuantity,
  firstOrderOnly: input.firstOrderOnly,
  oncePerCustomer: input.oncePerCustomer,
  startsAt: input.startsAt,
  endsAt: input.endsAt,
  usageLimit: input.usageLimit,
  isActive: input.isActive,
});

const snapshot = (d: Awaited<ReturnType<typeof lock>>) => ({ ...data({ ...d, kind: d.kind }), archivedAt: d.archivedAt });

async function checkInput(tx: Tx, input: DiscountInput, id: string | null) {
  if (!input.code && input.isActive) {
    // One lock for all automatic sales, so two saves at once cannot both take the last place.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('zivan.discounts.automatic'))`;
    const on = await tx.discount.count({ where: { code: null, isActive: true, archivedAt: null, ...(id ? { NOT: { id } } : {}) } });
    if (on >= DISCOUNT_LIMITS.maxAutomatic) {
      throw new DiscountError(`Up to ${DISCOUNT_LIMITS.maxAutomatic} automatic sales can be switched on at once. Switch off or archive one that has ended, or save this one switched off.`);
    }
  }
  if (input.code) {
    const taken = await tx.discount.findUnique({ where: { code: input.code }, select: { id: true } });
    if (taken && taken.id !== id) throw new DiscountError("Please check the highlighted fields.", { code: "Another discount already uses this code. Codes stay taken after a discount is archived." });
  }
  if (input.collectionId && !(await tx.collection.findUnique({ where: { id: input.collectionId }, select: { id: true } }))) {
    throw new DiscountError("Please check the highlighted fields.", { collectionId: "That collection no longer exists. Choose another." });
  }
}

/** A unique-code race between two saves ends here, not as a server error. */
function codeTaken(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/** Uses and savings per discount, cancelled orders aside. */
async function usage(ids: string[]) {
  if (ids.length === 0) return new Map<string, { uses: number; savedMinor: number }>();
  const rows = await db.discountRedemption.groupBy({
    by: ["discountId"],
    where: { discountId: { in: ids }, order: { status: { not: "CANCELLED" } } },
    _count: { _all: true },
    _sum: { amountMinor: true },
  });
  return new Map(rows.map((r) => [r.discountId, { uses: r._count._all, savedMinor: r._sum.amountMinor ?? 0 }]));
}

/** Staff-facing list: live and scheduled first, archived last. */
export async function listDiscounts(opts: { archived?: boolean } = {}) {
  const rows = await db.discount.findMany({
    where: { archivedAt: opts.archived ? { not: null } : null },
    orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
    take: 500,
    include: { collection: { select: { name: true } } },
  });
  const used = await usage(rows.map((r) => r.id));
  return rows.map((r) => ({ ...r, ...(used.get(r.id) ?? { uses: 0, savedMinor: 0 }) }));
}

export async function getDiscountForEdit(id: string) {
  const row = await db.discount.findUnique({ where: { id } });
  if (!row) return null;
  const used = (await usage([id])).get(id) ?? { uses: 0, savedMinor: 0 };
  const everUsed = (await db.discountRedemption.count({ where: { discountId: id } })) > 0;
  return { ...row, ...used, everUsed };
}

export function collectionsForDiscounts() {
  return db.collection.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } });
}

export async function createDiscount(staff: Staff, input: DiscountInput) {
  try {
    return await db.$transaction(async (tx) => {
      await checkInput(tx, input, null);
      const row = await tx.discount.create({ data: data(input) });
      await audit(tx, { staffId: staff.id, action: "discount.create", entity: "Discount", entityId: row.id, after: data(input) });
      return row;
    }, TX);
  } catch (error) {
    if (codeTaken(error)) throw new DiscountError("Please check the highlighted fields.", { code: "Another discount already uses this code." });
    throw error;
  }
}

export async function updateDiscount(staff: Staff, id: string, input: DiscountInput, updatedAtWas: string | null) {
  try {
    return await db.$transaction(async (tx) => {
      const before = await lock(tx, id);
      if (!updatedAtWas || before.updatedAt.toISOString() !== updatedAtWas) {
        throw new DiscountError("Someone else saved this discount while you were editing. Reload the page to see their changes, then make yours again.");
      }
      if (before.archivedAt) throw new DiscountError("This discount is archived. Bring it back before changing it.");
      // Orders that used a code keep its name; changing the code itself would make their records point at a code nobody typed.
      if (before.code !== input.code && (await tx.discountRedemption.count({ where: { discountId: id } })) > 0) {
        throw new DiscountError("Please check the highlighted fields.", { code: before.code ? "Orders have used this code, so it cannot change. Archive it and create a new one." : "Orders have used this sale, so it cannot become a code. Create a new discount instead." });
      }
      await checkInput(tx, input, id);
      const row = await tx.discount.update({ where: { id }, data: data(input) });
      await audit(tx, { staffId: staff.id, action: "discount.update", entity: "Discount", entityId: id, before: snapshot(before), after: data(input) });
      return row;
    }, TX);
  } catch (error) {
    if (codeTaken(error)) throw new DiscountError("Please check the highlighted fields.", { code: "Another discount already uses this code." });
    throw error;
  }
}

/** Archives (stops it for good, keeps its records) or brings it back, paused. */
export async function archiveDiscount(staff: Staff, id: string, archive: boolean) {
  return db.$transaction(async (tx) => {
    const before = await lock(tx, id);
    if (Boolean(before.archivedAt) === archive) return;
    await tx.discount.update({ where: { id }, data: archive ? { archivedAt: new Date(), isActive: false } : { archivedAt: null, isActive: false } });
    await audit(tx, { staffId: staff.id, action: archive ? "discount.archive" : "discount.restore", entity: "Discount", entityId: id, before: snapshot(before) });
  }, TX);
}

/** Deletes a discount no order has ever used. */
export async function deleteDiscount(staff: Staff, id: string) {
  return db.$transaction(async (tx) => {
    const before = await lock(tx, id);
    if ((await tx.discountRedemption.count({ where: { discountId: id } })) > 0) {
      throw new DiscountError("Orders have used this discount, so it is kept for their records. Archive it instead.");
    }
    await tx.discount.delete({ where: { id } });
    await audit(tx, { staffId: staff.id, action: "discount.delete", entity: "Discount", entityId: id, before: snapshot(before) });
  }, TX);
}
