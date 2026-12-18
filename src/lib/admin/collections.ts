import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { isSystemCollection, MAX_PIECES, moved, mustBeHandPicked, parseRule } from "@/lib/collections";
import { db } from "@/lib/db";
import { audit } from "@/lib/staff/audit";
import type { Staff } from "@/lib/staff/session";
import type { CollectionFields, CollectionInput } from "./collection-input";

/**
 * Admin writes to collections. Each change locks the collection row, checks, writes and records its
 * audit entry in one transaction. Callers (server actions) check the session with
 * requireStaff("catalog.collections"), then refresh the shop with updateTag(CATALOG_TAG).
 */

export class CollectionError extends Error {
  constructor(
    message: string,
    readonly fields: CollectionFields = {},
  ) {
    super(message);
  }
}

type Tx = Prisma.TransactionClient;
const TX = { maxWait: 10_000, timeout: 20_000 };

async function lock(tx: Tx, id: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Collection" WHERE id = ${id} FOR UPDATE`;
  if (!rows[0]) throw new CollectionError("This collection no longer exists.");
  const row = await tx.collection.findUniqueOrThrow({ where: { id }, include: { products: { orderBy: { sortOrder: "asc" }, select: { productId: true } } } });
  return row;
}

const snapshot = (c: Prisma.CollectionGetPayload<{ include: { products: { select: { productId: true } } } }>) => ({
  name: c.name,
  slug: c.slug,
  description: c.description,
  kind: c.kind,
  rule: c.rule,
  line: c.line,
  isFeatured: c.isFeatured,
  pieces: c.products.map((p) => p.productId),
});

/** Staff-facing list, in menu order. */
export function listCollections() {
  return db.collection.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], include: { _count: { select: { products: true } } } });
}

export function getCollectionForEdit(id: string) {
  return db.collection.findUnique({
    where: { id },
    include: {
      products: {
        orderBy: { sortOrder: "asc" },
        select: {
          product: {
            select: {
              id: true,
              name: true,
              status: true,
              line: true,
              category: { select: { name: true } },
              media: { orderBy: { sortOrder: "asc" }, take: 1, select: { key: true, alt: true } },
              variants: { select: { priceMinor: true, stock: true, reserved: true } },
            },
          },
        },
      },
    },
  });
}

/** Pieces staff may add: matching a name or SKU, not archived, not already in the collection. */
export function findPiecesToAdd(collectionId: string, q: string) {
  const term = q.trim().slice(0, 80);
  if (!term) return Promise.resolve([]);
  return db.product.findMany({
    where: {
      status: { not: "ARCHIVED" },
      collections: { none: { collectionId } },
      OR: [{ name: { contains: term, mode: "insensitive" } }, { variants: { some: { sku: { contains: term, mode: "insensitive" } } } }],
    },
    orderBy: { name: "asc" },
    take: 20,
    select: { id: true, name: true, status: true, line: true, category: { select: { name: true } }, media: { orderBy: { sortOrder: "asc" }, take: 1, select: { key: true, alt: true } } },
  });
}

export function categoriesForRules() {
  return db.category.findMany({ orderBy: [{ line: "asc" }, { sortOrder: "asc" }], select: { slug: true, name: true, line: true } });
}

async function checkInput(tx: Tx, input: CollectionInput, id: string | null) {
  const taken = await tx.collection.findUnique({ where: { slug: input.slug }, select: { id: true } });
  if (taken && taken.id !== id) throw new CollectionError("Please check the highlighted fields.", { slug: "Another collection already uses this web address." });
  if (input.rule?.categorySlug) {
    const where = { slug: input.rule.categorySlug, ...(input.rule.line ? { line: input.rule.line } : {}) };
    if (!(await tx.category.findFirst({ where }))) {
      throw new CollectionError("Please check the highlighted fields.", { rule: input.rule.line ? "Choose a category from that line." : "Choose a category from the list." });
    }
  }
}

const data = (input: CollectionInput) => ({
  name: input.name,
  slug: input.slug,
  description: input.description,
  kind: input.kind,
  rule: input.kind === "RULE" && input.rule ? (input.rule as Prisma.InputJsonValue) : Prisma.DbNull,
  line: input.line,
  isFeatured: input.isFeatured,
});

export async function createCollection(staff: Staff, input: CollectionInput) {
  return db.$transaction(async (tx) => {
    await checkInput(tx, input, null);
    const last = await tx.collection.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
    const row = await tx.collection.create({ data: { ...data(input), sortOrder: (last?.sortOrder ?? -1) + 1 } });
    await audit(tx, { staffId: staff.id, action: "collection.create", entity: "Collection", entityId: row.id, after: { ...data(input), rule: input.rule } });
    return row;
  }, TX);
}

export async function updateCollection(staff: Staff, id: string, input: CollectionInput, updatedAtWas: string | null) {
  return db.$transaction(async (tx) => {
    const before = await lock(tx, id);
    if (updatedAtWas && before.updatedAt.toISOString() !== updatedAtWas) {
      throw new CollectionError("Someone else saved this collection while you were editing. Reload the page to see their changes, then make yours again.");
    }
    if (isSystemCollection(before.slug) && input.slug !== before.slug) {
      throw new CollectionError("Please check the highlighted fields.", { slug: "The shop's own pages use this address, so it cannot change." });
    }
    if (mustBeHandPicked(before.slug) && input.kind !== "MANUAL") {
      throw new CollectionError("New and Bestseller badges come from this list, so its pieces must be hand-picked.");
    }
    await checkInput(tx, input, id);
    const row = await tx.collection.update({ where: { id }, data: data(input) });
    await audit(tx, { staffId: staff.id, action: "collection.update", entity: "Collection", entityId: id, before: snapshot(before), after: { ...data(input), rule: input.rule } });
    return row;
  }, TX);
}

export async function deleteCollection(staff: Staff, id: string) {
  return db.$transaction(async (tx) => {
    const before = await lock(tx, id);
    if (isSystemCollection(before.slug)) throw new CollectionError("The shop's own pages use this collection, so it cannot be deleted. Remove its pieces instead.");
    const discounts = await tx.discount.count({ where: { collectionId: id } });
    if (discounts > 0) throw new CollectionError(`${discounts === 1 ? "A discount covers" : `${discounts} discounts cover`} this collection, archived ones included. Change ${discounts === 1 ? "it" : "them"} to other pieces first.`);
    await tx.collection.delete({ where: { id } }); // its piece links go with it (onDelete: Cascade); the pieces stay
    await audit(tx, { staffId: staff.id, action: "collection.delete", entity: "Collection", entityId: id, before: snapshot(before) });
  }, TX);
}

async function manual(tx: Tx, id: string) {
  const c = await lock(tx, id);
  if (c.kind !== "MANUAL") throw new CollectionError("This collection picks its pieces by a rule. Switch it to hand-picked to choose pieces yourself.");
  return c;
}

async function renumber(tx: Tx, id: string, ids: string[]) {
  for (const [sortOrder, productId] of ids.entries()) {
    await tx.collectionProduct.update({ where: { collectionId_productId: { collectionId: id, productId } }, data: { sortOrder } });
  }
}

export async function addPieces(staff: Staff, id: string, productIds: string[]) {
  return db.$transaction(async (tx) => (await addPiecesIn(tx, staff, id, productIds)).length, TX);
}

/** addPieces inside a transaction the caller already holds (the products list adds its own audit entries). */
export async function addPiecesIn(tx: Tx, staff: Staff, id: string, productIds: string[]) {
  const wanted = [...new Set(productIds)].slice(0, MAX_PIECES);
  if (wanted.length === 0) throw new CollectionError("Choose at least one piece to add.");
  {
    const c = await manual(tx, id);
    const have = new Set(c.products.map((p) => p.productId));
    const found = await tx.product.findMany({ where: { id: { in: wanted }, status: { not: "ARCHIVED" } }, select: { id: true } });
    const ok = new Set(found.map((p) => p.id));
    const adding = wanted.filter((p) => ok.has(p) && !have.has(p));
    if (adding.length === 0) throw new CollectionError("Those pieces are already in the collection, archived or no longer exist.");
    if (have.size + adding.length > MAX_PIECES) throw new CollectionError(`A collection can hold up to ${MAX_PIECES} pieces.`);
    await tx.collectionProduct.createMany({ data: adding.map((productId, i) => ({ collectionId: id, productId, sortOrder: have.size + i })) });
    await audit(tx, { staffId: staff.id, action: "collection.pieces.add", entity: "Collection", entityId: id, after: { added: adding } });
    return adding;
  }
}

export async function removePiece(staff: Staff, id: string, productId: string) {
  return db.$transaction(async (tx) => {
    const c = await manual(tx, id);
    const ids = c.products.map((p) => p.productId);
    if (!ids.includes(productId)) return; // already gone: nothing to do
    await tx.collectionProduct.delete({ where: { collectionId_productId: { collectionId: id, productId } } });
    await renumber(tx, id, ids.filter((p) => p !== productId));
    await audit(tx, { staffId: staff.id, action: "collection.pieces.remove", entity: "Collection", entityId: id, before: { productId, position: ids.indexOf(productId) } });
  }, TX);
}

export async function movePiece(staff: Staff, id: string, productId: string, direction: -1 | 1) {
  return db.$transaction(async (tx) => {
    const c = await manual(tx, id);
    const ids = c.products.map((p) => p.productId);
    const next = moved(ids, productId, direction);
    if (next === ids) return;
    await renumber(tx, id, next);
    await audit(tx, { staffId: staff.id, action: "collection.pieces.move", entity: "Collection", entityId: id, before: { order: ids }, after: { order: next } });
  }, TX);
}

/** Moves a collection a step up or down the list, which is the order the menus show them in. */
export async function moveCollection(staff: Staff, id: string, direction: -1 | 1) {
  return db.$transaction(async (tx) => {
    // Renumbering touches every row, so lock them all, always in the same order.
    const all = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Collection" ORDER BY "sortOrder", name, id FOR UPDATE`;
    const ids = all.map((c) => c.id);
    if (!ids.includes(id)) throw new CollectionError("This collection no longer exists.");
    const next = moved(ids, id, direction);
    if (next === ids) return;
    // Raw update: the order is not an edit of the collection, so its updatedAt (the editor's stale-edit check) stays.
    for (const [sortOrder, cid] of next.entries()) await tx.$executeRaw`UPDATE "Collection" SET "sortOrder" = ${sortOrder} WHERE id = ${cid}`;
    await audit(tx, { staffId: staff.id, action: "collection.move", entity: "Collection", entityId: id, before: { position: ids.indexOf(id) }, after: { position: next.indexOf(id) } });
  }, TX);
}

/** The stored rule of a collection, if it is a rule collection with a rule we can read. */
export const ruleOf = (c: { kind: string; rule: Prisma.JsonValue }) => (c.kind === "RULE" ? parseRule(c.rule) : null);
