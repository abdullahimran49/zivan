import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "../db";
import type { Staff } from "../staff/session";
import { rupees } from "../money";
import type { CollectionInput } from "./collection-input";
import { addPieces, CollectionError, createCollection, deleteCollection, moveCollection, movePiece, removePiece, updateCollection } from "./collections";

/** Collection writes against a real Postgres. Everything created here is removed afterwards. */

const run = randomBytes(4).toString("hex");
const made = { collections: [] as string[], products: [] as string[] };
let manager: Staff;
let category = { id: "" };
const pieces: Record<"a" | "b" | "c" | "archived", string> = { a: "", b: "", c: "", archived: "" };

const input = (over: Partial<CollectionInput> = {}): CollectionInput => ({
  name: `IT collection ${run}`,
  slug: `it-${run}-${randomBytes(2).toString("hex")}`,
  description: "",
  kind: "MANUAL",
  line: null,
  isFeatured: false,
  rule: null,
  ...over,
});

async function create(over: Partial<CollectionInput> = {}) {
  const c = await createCollection(manager, input(over));
  made.collections.push(c.id);
  return c;
}

const order = async (id: string) => (await db.collectionProduct.findMany({ where: { collectionId: id }, orderBy: { sortOrder: "asc" } })).map((l) => [l.productId, l.sortOrder]);
const audits = (id: string) => db.auditLog.findMany({ where: { entityId: id }, orderBy: { createdAt: "asc" }, select: { action: true } });

beforeAll(async () => {
  const u = await db.staffUser.create({ data: { email: `it-col-${run}@zivan.test`, name: "IT Manager", role: "MANAGER", twoFactorEnabled: true } });
  manager = { id: u.id, name: u.name, email: u.email, role: "MANAGER", twoFactorEnabled: true };
  category = await db.category.create({ data: { line: "SILVER", slug: `it-col-${run}`, name: `IT ${run}` } });
  for (const key of Object.keys(pieces) as (keyof typeof pieces)[]) {
    const p = await db.product.create({
      data: { line: "SILVER", categoryId: category.id, name: `IT ${key} ${run}`, slug: `it-col-${key}-${run}`, status: key === "archived" ? "ARCHIVED" : "LIVE" },
    });
    pieces[key] = p.id;
    made.products.push(p.id);
  }
});

afterAll(async () => {
  await db.auditLog.deleteMany({ where: { staffId: manager.id } });
  await db.collection.deleteMany({ where: { id: { in: made.collections } } });
  await db.product.deleteMany({ where: { id: { in: made.products } } });
  await db.category.delete({ where: { id: category.id } });
  await db.staffUser.delete({ where: { id: manager.id } });
  await db.$disconnect();
});

describe("collections", () => {
  it("are created at the end of the menu order, with an audit entry", async () => {
    const last = await db.collection.findFirst({ orderBy: { sortOrder: "desc" } });
    const c = await create({ isFeatured: true, line: "SILVER" });
    expect(c.sortOrder).toBe((last?.sortOrder ?? -1) + 1);
    expect(await audits(c.id)).toEqual([{ action: "collection.create" }]);
  });

  it("refuse an address another collection uses", async () => {
    const first = await create();
    await expect(create({ slug: first.slug })).rejects.toMatchObject({ fields: { slug: expect.any(String) } });
  });

  it("store a rule only for rule collections, and check its category exists", async () => {
    const ruled = await create({ kind: "RULE", rule: { line: "SILVER", categorySlug: `it-col-${run}`, maxPriceMinor: rupees(5000) } });
    expect(ruled.rule).toEqual({ line: "SILVER", categorySlug: `it-col-${run}`, maxPriceMinor: rupees(5000) });
    await expect(create({ kind: "RULE", rule: { line: "FASHION", categorySlug: `it-col-${run}` } })).rejects.toBeInstanceOf(CollectionError);
    const back = await updateCollection(manager, ruled.id, input({ slug: ruled.slug, kind: "MANUAL", rule: null }), ruled.updatedAt.toISOString());
    expect(back.rule).toBeNull();
  });

  it("refuse a save over someone else's newer save", async () => {
    const c = await create();
    await updateCollection(manager, c.id, input({ slug: c.slug, name: "First" }), c.updatedAt.toISOString());
    await expect(updateCollection(manager, c.id, input({ slug: c.slug, name: "Second" }), c.updatedAt.toISOString())).rejects.toThrow(/Someone else saved/);
    expect((await db.collection.findUniqueOrThrow({ where: { id: c.id } })).name).toBe("First");
  });

  it("keep the address of the shop's own collections, and never delete them", async () => {
    const eid = await db.collection.findUnique({ where: { slug: "eid" } });
    const bestsellers = await db.collection.findUnique({ where: { slug: "bestsellers" } });
    if (!eid || !bestsellers) throw new Error("Seed the database first (npx prisma db seed).");
    await expect(updateCollection(manager, eid.id, input({ name: eid.name, slug: "eid-2" }), null)).rejects.toMatchObject({ fields: { slug: expect.any(String) } });
    await expect(deleteCollection(manager, eid.id)).rejects.toThrow(/cannot be deleted/);
    await expect(updateCollection(manager, bestsellers.id, input({ name: bestsellers.name, slug: "bestsellers", kind: "RULE", rule: { inStockOnly: true } }), null)).rejects.toThrow(/hand-picked/);
    expect(await db.collection.findUnique({ where: { slug: "eid" } })).toMatchObject({ slug: "eid", updatedAt: eid.updatedAt });
  });
});

describe("pieces in a hand-picked collection", () => {
  it("are added once each, in order, skipping archived and unknown pieces", async () => {
    const c = await create();
    expect(await addPieces(manager, c.id, [pieces.a, pieces.b, pieces.a, pieces.archived, "nosuchpiece0000000000"])).toBe(2);
    expect(await addPieces(manager, c.id, [pieces.c])).toBe(1);
    await expect(addPieces(manager, c.id, [pieces.a])).rejects.toThrow(/already in the collection/);
    await expect(addPieces(manager, c.id, [])).rejects.toThrow(/at least one/);
    expect(await order(c.id)).toEqual([[pieces.a, 0], [pieces.b, 1], [pieces.c, 2]]);
  });

  it("move a step at a time and close the gap when one is removed, leaving the piece itself", async () => {
    const c = await create();
    await addPieces(manager, c.id, [pieces.a, pieces.b, pieces.c]);
    await movePiece(manager, c.id, pieces.c, -1);
    expect(await order(c.id)).toEqual([[pieces.a, 0], [pieces.c, 1], [pieces.b, 2]]);
    await movePiece(manager, c.id, pieces.a, -1); // already first: nothing happens
    await removePiece(manager, c.id, pieces.c);
    await removePiece(manager, c.id, pieces.c); // twice is harmless
    expect(await order(c.id)).toEqual([[pieces.a, 0], [pieces.b, 1]]);
    expect(await db.product.findUnique({ where: { id: pieces.c } })).not.toBeNull();
    expect((await audits(c.id)).map((a) => a.action)).toEqual(["collection.create", "collection.pieces.add", "collection.pieces.move", "collection.pieces.remove"]);
  });

  it("cannot be chosen by hand in a rule collection", async () => {
    const c = await create({ kind: "RULE", rule: { line: "SILVER" } });
    await expect(addPieces(manager, c.id, [pieces.a])).rejects.toThrow(/by a rule/);
  });

  it("stay put while ten moves run at once, with no gaps or repeats", async () => {
    const c = await create();
    await addPieces(manager, c.id, [pieces.a, pieces.b, pieces.c]);
    await Promise.all(Array.from({ length: 10 }, (_, i) => movePiece(manager, c.id, [pieces.a, pieces.b, pieces.c][i % 3], i % 2 ? 1 : -1)));
    const after = await order(c.id);
    expect(after.map(([, n]) => n)).toEqual([0, 1, 2]);
    expect(new Set(after.map(([id]) => id)).size).toBe(3);
  });
});

describe("menu order and deleting", () => {
  it("moves a collection without counting as an edit of it", async () => {
    const one = await create();
    const two = await create();
    await moveCollection(manager, two.id, -1);
    const [a, b] = await Promise.all([db.collection.findUniqueOrThrow({ where: { id: one.id } }), db.collection.findUniqueOrThrow({ where: { id: two.id } })]);
    expect(b.sortOrder).toBeLessThan(a.sortOrder);
    expect(b.updatedAt).toEqual(two.updatedAt); // an open editor can still save
  });

  it("deletes a collection and its links but keeps its pieces", async () => {
    const c = await create();
    await addPieces(manager, c.id, [pieces.a]);
    await deleteCollection(manager, c.id);
    expect(await db.collection.findUnique({ where: { id: c.id } })).toBeNull();
    expect(await db.collectionProduct.count({ where: { collectionId: c.id } })).toBe(0);
    expect(await db.product.findUnique({ where: { id: pieces.a } })).not.toBeNull();
    expect((await audits(c.id)).at(-1)).toEqual({ action: "collection.delete" });
    await expect(deleteCollection(manager, c.id)).rejects.toThrow(/no longer exists/);
  });
});
