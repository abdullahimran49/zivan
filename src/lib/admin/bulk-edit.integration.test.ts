import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "../db";
import type { Role } from "../staff/roles";
import type { Staff } from "../staff/session";
import { bulkProducts, ProductSaveError, quickEditProduct } from "./products";

/** Quick edit and bulk actions from the products list, against a real Postgres. Cleans up after itself. */

const run = randomBytes(4).toString("hex");
const made = { staff: [] as string[], products: [] as string[], collections: [] as string[] };
let cat = "";
let owner: Staff;
let uploader: Staff;

async function staff(role: Role): Promise<Staff> {
  const u = await db.staffUser.create({ data: { email: `bulk-${run}-${role.toLowerCase()}@zivan.test`, name: `Bulk ${role}`, role, twoFactorEnabled: true } });
  made.staff.push(u.id);
  return { id: u.id, name: u.name, email: u.email, role, twoFactorEnabled: true };
}

type Opts = { status?: "DRAFT" | "LIVE" | "ARCHIVED"; photo?: boolean | "no-alt"; prices?: number[]; compareAt?: (number | null)[]; silver?: boolean; stock?: number };
async function piece(o: Opts = {}) {
  const n = randomBytes(3).toString("hex");
  const prices = o.prices ?? [1850_00];
  const p = await db.product.create({
    data: {
      line: "FASHION",
      categoryId: cat,
      name: `Bulk ${run} ${n}`,
      slug: `bulk-${run}-${n}`,
      status: o.status ?? "DRAFT",
      pricingMode: o.silver ? "SILVER_RATE" : "FIXED",
      variants: { create: prices.map((priceMinor, i) => ({ sku: `BK${run}${n}${i}`.toUpperCase(), priceMinor, compareAtMinor: o.compareAt?.[i] ?? null, stock: o.stock ?? 5, sortOrder: i, isDefault: i === 0 })) },
      media: o.photo ? { create: { key: `t/${n}`, width: 800, height: 800, alt: o.photo === "no-alt" ? "" : "A ring" } } : undefined,
    },
    include: { variants: { orderBy: { sortOrder: "asc" } } },
  });
  made.products.push(p.id);
  return p;
}

const rowsOf = (p: Awaited<ReturnType<typeof piece>>, change: (v: { price: string; stock: string; stockWas: string }, i: number) => Partial<{ price: string; stock: string }> = () => ({})) =>
  p.variants.map((v, i) => {
    const base = { price: String(v.priceMinor / 100), stock: String(v.stock), stockWas: String(v.stock) };
    return { variantId: v.id, ...base, ...change(base, i) };
  });

beforeAll(async () => {
  cat = (await db.category.create({ data: { line: "FASHION", slug: `bulk-${run}`, name: `Bulk ${run}` } })).id;
  owner = await staff("OWNER");
  uploader = await staff("UPLOADER");
});

afterAll(async () => {
  await db.auditLog.deleteMany({ where: { staffId: { in: made.staff } } });
  await db.collection.deleteMany({ where: { id: { in: made.collections } } });
  await db.product.deleteMany({ where: { id: { in: made.products } } });
  await db.category.deleteMany({ where: { id: cat } });
  await db.staffUser.deleteMany({ where: { id: { in: made.staff } } });
  await db.$disconnect();
});

describe("quick edit", () => {
  it("changes price and stock, drops an old price no longer above it, and is audited", async () => {
    const p = await piece({ prices: [2000_00], compareAt: [2200_00] });
    await quickEditProduct(owner, p.id, rowsOf(p, () => ({ price: "2,500", stock: "9" })), p.updatedAt.toISOString());
    const v = await db.variant.findUniqueOrThrow({ where: { id: p.variants[0].id } });
    expect(v).toMatchObject({ priceMinor: 2500_00, compareAtMinor: null, stock: 9 });
    const log = await db.auditLog.findFirstOrThrow({ where: { entityId: p.id, action: "product.quickEdit" } });
    expect(log.staffId).toBe(owner.id);
  });

  it("keeps sales made meanwhile: stock moves by the change made", async () => {
    const p = await piece({ stock: 5 });
    await db.variant.update({ where: { id: p.variants[0].id }, data: { stock: 3 } }); // two sold
    await quickEditProduct(owner, p.id, rowsOf(p, () => ({ stock: "10" })), p.updatedAt.toISOString()); // +5 from what the list showed
    expect((await db.variant.findUniqueOrThrow({ where: { id: p.variants[0].id } })).stock).toBe(8);
  });

  it("refuses stock that would go below 0 after sales, and saves nothing", async () => {
    const p = await piece({ stock: 2 });
    await db.variant.update({ where: { id: p.variants[0].id }, data: { stock: 0 } });
    await expect(quickEditProduct(owner, p.id, rowsOf(p, () => ({ price: "999", stock: "1" })), p.updatedAt.toISOString())).rejects.toMatchObject({ fields: { [`${p.variants[0].id}.stock`]: expect.any(String) } });
    expect(await db.variant.findUniqueOrThrow({ where: { id: p.variants[0].id } })).toMatchObject({ stock: 0, priceMinor: 1850_00 });
  });

  it("refuses a stale list, bad numbers and another piece's sizes", async () => {
    const p = await piece();
    const other = await piece();
    await expect(quickEditProduct(owner, p.id, rowsOf(p), new Date(0).toISOString())).rejects.toThrow(/Someone else changed/);
    await expect(quickEditProduct(owner, p.id, rowsOf(p, () => ({ price: "abc" })), p.updatedAt.toISOString())).rejects.toBeInstanceOf(ProductSaveError);
    await expect(quickEditProduct(owner, p.id, rowsOf(other), p.updatedAt.toISOString())).rejects.toThrow(/Reload the list/);
    await expect(quickEditProduct(owner, "cl0000000000nothere", rowsOf(p), p.updatedAt.toISOString())).rejects.toThrow(/no longer exists/);
  });

  it("an Uploader may quick-edit drafts but not live pieces; silver-rate prices are not changed here", async () => {
    const live = await piece({ status: "LIVE", photo: true });
    await expect(quickEditProduct(uploader, live.id, rowsOf(live, () => ({ stock: "1" })), live.updatedAt.toISOString())).rejects.toThrow(/Owner or Manager/);
    const silver = await piece({ silver: true });
    await quickEditProduct(uploader, silver.id, rowsOf(silver, () => ({ price: "1", stock: "4" })), silver.updatedAt.toISOString());
    expect(await db.variant.findUniqueOrThrow({ where: { id: silver.variants[0].id } })).toMatchObject({ priceMinor: 1850_00, stock: 4 });
  });
});

describe("bulk actions", () => {
  it("put live only pieces that are ready, and say why the others were not", async () => {
    const ready = await piece({ photo: true });
    const noPhoto = await piece();
    const noAlt = await piece({ photo: "no-alt" });
    const archived = await piece({ status: "ARCHIVED", photo: true });
    const out = await bulkProducts(owner, { action: "publish", ids: [ready.id, noPhoto.id, noAlt.id, archived.id, "cl0000000000gone0000"] });
    expect(out.changed).toEqual([ready.id]);
    expect(out.skipped.map((s) => s.reason).sort()).toEqual(["add a photo first", "archived: restore it first", "describe every photo first", "no longer exist"]);
    expect((await db.product.findUniqueOrThrow({ where: { id: ready.id } })).status).toBe("LIVE");
    expect((await db.product.findUniqueOrThrow({ where: { id: noPhoto.id } })).status).toBe("DRAFT");
    expect(await db.auditLog.count({ where: { entityId: ready.id, action: "product.bulk.publish" } })).toBe(1);
  });

  it("hide, archive and restore", async () => {
    const a = await piece({ status: "LIVE", photo: true });
    const b = await piece();
    expect((await bulkProducts(owner, { action: "hide", ids: [a.id, b.id] })).changed).toEqual([a.id]);
    expect((await bulkProducts(owner, { action: "archive", ids: [a.id, b.id] })).changed.sort()).toEqual([a.id, b.id].sort());
    expect((await bulkProducts(owner, { action: "restore", ids: [a.id] })).changed).toEqual([a.id]);
    expect((await db.product.findUniqueOrThrow({ where: { id: a.id } })).status).toBe("DRAFT");
  });

  it("markdown every size from its full price, never stacking, then end it", async () => {
    const p = await piece({ prices: [2000_00, 3000_00] });
    const silver = await piece({ silver: true });
    const out = await bulkProducts(owner, { action: "markdown", ids: [p.id, silver.id], percent: 10 });
    expect(out).toMatchObject({ changed: [p.id], skipped: [{ reason: "priced by the silver rate" }] });
    await bulkProducts(owner, { action: "markdown", ids: [p.id], percent: 25 });
    const after = await db.variant.findMany({ where: { productId: p.id }, orderBy: { sortOrder: "asc" } });
    expect(after.map((v) => [v.priceMinor, v.compareAtMinor])).toEqual([[1500_00, 2000_00], [2250_00, 3000_00]]);
    await bulkProducts(owner, { action: "endMarkdown", ids: [p.id] });
    const back = await db.variant.findMany({ where: { productId: p.id }, orderBy: { sortOrder: "asc" } });
    expect(back.map((v) => [v.priceMinor, v.compareAtMinor])).toEqual([[2000_00, null], [3000_00, null]]);
  });

  it("add to a hand-picked collection, skipping archived pieces and ones already in it", async () => {
    const c = await db.collection.create({ data: { name: `Bulk ${run}`, slug: `bulk-${run}` } });
    made.collections.push(c.id);
    const a = await piece();
    const b = await piece({ status: "ARCHIVED" });
    expect(await bulkProducts(owner, { action: "addToCollection", ids: [a.id, b.id], collectionId: c.id })).toEqual({ changed: [a.id], skipped: [{ name: b.name, reason: "archived" }] });
    expect((await bulkProducts(owner, { action: "addToCollection", ids: [a.id], collectionId: c.id })).skipped).toEqual([{ name: a.name, reason: "already in it" }]);
    expect(await db.collectionProduct.count({ where: { collectionId: c.id } })).toBe(1);
    // Traceable from the piece as well as the collection.
    expect(await db.auditLog.count({ where: { entity: "Product", entityId: a.id, action: "product.bulk.addToCollection" } })).toBe(1);
  });

  it("are for Owners and Managers only", async () => {
    const p = await piece();
    await expect(bulkProducts(uploader, { action: "archive", ids: [p.id] })).rejects.toThrow(/cannot/);
    await expect(bulkProducts(uploader, { action: "addToCollection", ids: [p.id], collectionId: "cl0000000000none0000" })).rejects.toThrow(/cannot/);
    expect((await db.product.findUniqueOrThrow({ where: { id: p.id } })).status).toBe("DRAFT");
  });
});
