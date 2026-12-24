import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "../db";
import type { Staff } from "../staff/session";
import type { Role } from "../staff/roles";
import { productSchema } from "./product-input";
import { ProductSaveError, publishScheduled, saveProduct } from "./products";
import { SCHEDULE_RULES } from "./schedule";
import { setSilverRate } from "./silver";
import { addStaff, changeRole, resetSignIn, setActive, StaffError } from "./staff";

/** Admin writes against a real Postgres. Everything created here is removed afterwards. */

const run = randomBytes(4).toString("hex");
const made = { staff: [] as string[], products: [] as string[], rates: [] as string[] };
let silverCat = { id: "", slug: "" };
let fashionCat = { id: "", slug: "" };

async function staff(role: Role): Promise<Staff> {
  const u = await db.staffUser.create({ data: { email: `it-${run}-${role.toLowerCase()}-${randomBytes(2).toString("hex")}@zivan.test`, name: `IT ${role}`, role, twoFactorEnabled: true } });
  made.staff.push(u.id);
  return { id: u.id, name: u.name, email: u.email, role, twoFactorEnabled: true };
}

beforeAll(async () => {
  silverCat = await db.category.create({ data: { line: "SILVER", slug: `rings-${run}`, name: `IT rings ${run}` } });
  fashionCat = await db.category.create({ data: { line: "FASHION", slug: `earrings-${run}`, name: `IT earrings ${run}` } });
});

afterAll(async () => {
  await db.auditLog.deleteMany({ where: { OR: [{ staffId: { in: made.staff } }, { entityId: { in: made.products } }] } });
  await db.silverRate.deleteMany({ where: { id: { in: made.rates } } });
  await db.product.deleteMany({ where: { id: { in: made.products } } });
  await db.category.deleteMany({ where: { id: { in: [silverCat.id, fashionCat.id] } } });
  await db.staffUser.deleteMany({ where: { id: { in: made.staff } } });
  await db.$disconnect();
});

const input = (over: Record<string, unknown> = {}, variants: Record<string, string>[] = [{ price: "1850", stock: "5" }]) =>
  productSchema.parse({
    name: `IT piece ${run} ${randomBytes(2).toString("hex")}`,
    line: "FASHION",
    categoryId: fashionCat.id,
    description: "",
    pricingMode: "FIXED",
    makingCharge: "",
    metal: "",
    purity: "",
    plating: "",
    stone: "",
    nickelFree: false,
    dimensions: "",
    careNotes: "",
    inTheBox: "",
    seoTitle: "",
    seoDescription: "",
    ...over,
    variants: variants.map((v, i) => ({ id: "", sku: "", size: variants.length > 1 ? `S${i}` : "", colour: "", price: "", compareAt: "", cost: "", weight: "", stock: "0", stockWas: "0", ...v })),
  });

async function create(by: Staff, over: Record<string, unknown> = {}, variants?: Record<string, string>[]) {
  const r = await saveProduct(by, null, input(over, variants), "save", null);
  made.products.push(r.id);
  return db.product.findUniqueOrThrow({ where: { id: r.id }, include: { variants: { orderBy: { sortOrder: "asc" } } } });
}

const editOf = (p: Awaited<ReturnType<typeof create>>, stock: number, extra: Record<string, unknown> = {}) =>
  input({ name: p.name, ...extra }, [{ id: p.variants[0].id, sku: p.variants[0].sku, price: "1850", stock: String(stock), stockWas: String(p.variants[0].stock) }]);

/** A time staff can schedule: the first half hour at least an hour from now (scheduleError). */
const halfHourAhead = () => new Date(Math.ceil((Date.now() + 60 * 60_000) / SCHEDULE_RULES.stepMs) * SCHEDULE_RULES.stepMs);

describe("saving pieces", () => {
  it("creates a draft with a numbered SKU, a slug and an audit entry", async () => {
    const owner = await staff("OWNER");
    const p = await create(owner);
    expect(p.status).toBe("DRAFT");
    expect(p.variants[0].sku).toMatch(new RegExp(`^ZV-FSH-${fashionCat.slug.slice(0, 3).toUpperCase()}`));
    expect(p.slug).toMatch(/^it-piece-/);
    expect(await db.auditLog.count({ where: { entityId: p.id, action: "product.create" } })).toBe(1);
  });

  it("moves stock by the change made, keeping a sale that happened during the edit", async () => {
    const owner = await staff("OWNER");
    const p = await create(owner);
    // Staff opens the editor at stock 5; an order then takes 1; staff saves stock 8 (+3).
    await db.variant.update({ where: { id: p.variants[0].id }, data: { stock: { decrement: 1 } } });
    await saveProduct(owner, p.id, editOf(p, 8), "save", p.updatedAt.toISOString());
    expect((await db.variant.findUniqueOrThrow({ where: { id: p.variants[0].id } })).stock).toBe(7);
  });

  it("refuses a reduction that sales already used up, and changes nothing", async () => {
    const owner = await staff("OWNER");
    const p = await create(owner);
    await db.variant.update({ where: { id: p.variants[0].id }, data: { stock: 1 } }); // 4 sold meanwhile
    const err = await saveProduct(owner, p.id, editOf(p, 0, { name: "Renamed" }), "save", p.updatedAt.toISOString()).catch((e) => e);
    expect(err).toBeInstanceOf(ProductSaveError);
    expect(err.fields["variants.0.stock"]).toMatch(/changed while you were editing/);
    const after = await db.product.findUniqueOrThrow({ where: { id: p.id }, include: { variants: true } });
    expect(after.name).toBe(p.name);
    expect(after.variants[0].stock).toBe(1);
  });

  it("refuses a save over someone else's newer save", async () => {
    const owner = await staff("OWNER");
    const p = await create(owner);
    await saveProduct(owner, p.id, editOf(p, 5), "save", p.updatedAt.toISOString());
    await expect(saveProduct(owner, p.id, editOf(p, 5), "save", p.updatedAt.toISOString())).rejects.toThrow(/Someone else saved/);
  });

  it("lets uploaders draft but not publish, and locks live pieces against them", async () => {
    const uploader = await staff("UPLOADER");
    const manager = await staff("MANAGER");
    const p = await create(uploader);
    await expect(saveProduct(uploader, p.id, editOf(p, 5), "publish", null)).rejects.toThrow(/Only an Owner or Manager/);
    await db.media.create({ data: { productId: p.id, key: `products/${p.id}/it`, width: 800, height: 1000, alt: "Front" } });
    await saveProduct(manager, p.id, editOf(p, 5), "publish", null);
    expect((await db.product.findUniqueOrThrow({ where: { id: p.id } })).status).toBe("LIVE");
    await expect(saveProduct(uploader, p.id, editOf(p, 5), "save", null)).rejects.toThrow(/live, scheduled or archived/);
  });

  it("needs a described photo before a piece goes live, and keeps a live piece's link", async () => {
    const owner = await staff("OWNER");
    const p = await create(owner);
    await expect(saveProduct(owner, p.id, editOf(p, 5), "publish", null)).rejects.toThrow(/at least one photo/);
    await db.media.create({ data: { productId: p.id, key: `products/${p.id}/it`, width: 800, height: 1000, alt: " " } });
    await expect(saveProduct(owner, p.id, editOf(p, 5), "publish", null)).rejects.toThrow(/Describe every photo/);
    await db.media.updateMany({ where: { productId: p.id }, data: { alt: "Front" } });
    await saveProduct(owner, p.id, editOf(p, 5), "publish", null);
    await saveProduct(owner, p.id, editOf(p, 5, { name: "A whole new name" }), "save", null);
    expect((await db.product.findUniqueOrThrow({ where: { id: p.id } })).slug).toBe(p.slug);
  });

  it("schedules a piece, then puts it live on time with an audit entry and no staff member", async () => {
    const owner = await staff("OWNER");
    const uploader = await staff("UPLOADER");
    const p = await create(owner);
    const soon = halfHourAhead();
    await expect(saveProduct(owner, p.id, editOf(p, 5), "schedule", null, soon)).rejects.toThrow(/at least one photo/);
    await db.media.create({ data: { productId: p.id, key: `products/${p.id}/it`, width: 800, height: 1000, alt: "Front" } });
    await expect(saveProduct(uploader, p.id, editOf(p, 5), "schedule", null, soon)).rejects.toThrow(/Only an Owner or Manager/);
    const tooSoon = await saveProduct(owner, p.id, editOf(p, 5), "schedule", null, new Date(Date.now() + 60_000)).catch((e) => e);
    expect(tooSoon).toBeInstanceOf(ProductSaveError);
    expect(tooSoon.fields.publishAt).toMatch(/5 minutes/);

    await saveProduct(owner, p.id, editOf(p, 5), "schedule", null, soon);
    expect(await db.product.findUniqueOrThrow({ where: { id: p.id } })).toMatchObject({ status: "SCHEDULED", publishAt: soon });

    // Not yet due: nothing moves. Due: it goes live once, however often the job runs.
    expect((await publishScheduled(new Date())).map((m) => m.id)).not.toContain(p.id);
    const later = new Date(soon.getTime() + 60_000);
    expect((await publishScheduled(later)).map((m) => m.id)).toContain(p.id);
    expect((await publishScheduled(later)).map((m) => m.id)).not.toContain(p.id);
    expect((await db.product.findUniqueOrThrow({ where: { id: p.id } })).status).toBe("LIVE");
    expect(await db.auditLog.findFirst({ where: { entityId: p.id, action: "product.live" } })).toMatchObject({ staffId: null });
  });

  it("leaves a scheduled piece without photos scheduled, and clears the time when it is hidden", async () => {
    const owner = await staff("OWNER");
    const p = await create(owner);
    const at = halfHourAhead();
    await db.media.create({ data: { productId: p.id, key: `products/${p.id}/it`, width: 800, height: 1000, alt: "Front" } });
    await saveProduct(owner, p.id, editOf(p, 5), "schedule", null, at);
    await db.media.deleteMany({ where: { productId: p.id } });
    expect((await publishScheduled(new Date(at.getTime() + 60_000))).map((m) => m.id)).not.toContain(p.id);
    expect((await db.product.findUniqueOrThrow({ where: { id: p.id } })).status).toBe("SCHEDULED");

    await saveProduct(owner, p.id, editOf(p, 5), "unpublish", null);
    expect(await db.product.findUniqueOrThrow({ where: { id: p.id } })).toMatchObject({ status: "DRAFT", publishAt: null });
  });

  it("will not remove a size that has been ordered", async () => {
    const owner = await staff("OWNER");
    const p = await create(owner, {}, [{ price: "100", stock: "1" }, { price: "100", stock: "1" }]);
    const phone = `+923${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
    const customer = await db.customer.create({ data: { phone } });
    const order = await db.order.create({
      data: {
        customerId: customer.id,
        shipName: "IT",
        shipPhone: phone,
        shipCity: "Lahore",
        shipLine1: "x",
        subtotalMinor: 100,
        totalMinor: 100,
        items: { create: { productId: p.id, variantId: p.variants[1].id, name: p.name, sku: p.variants[1].sku, line: "FASHION", unitPriceMinor: 100, quantity: 1, lineTotalMinor: 100 } },
      },
    });
    const keepFirstOnly = input({ name: p.name }, [{ id: p.variants[0].id, sku: p.variants[0].sku, price: "100", stock: "1", stockWas: "1" }]);
    await expect(saveProduct(owner, p.id, keepFirstOnly, "save", null)).rejects.toThrow(/has been ordered before/);
    await db.order.delete({ where: { id: order.id } });
    await db.customer.delete({ where: { id: customer.id } });
  });

  it("refuses a SKU another piece uses", async () => {
    const owner = await staff("OWNER");
    const a = await create(owner);
    await expect(create(owner, {}, [{ sku: a.variants[0].sku, price: "1", stock: "1" }])).rejects.toThrow(/already used by another piece/);
  });
});

describe("silver rate", () => {
  it("prices silver-rate pieces from weight and making charge, and reprices them when the rate changes", async () => {
    const owner = await staff("OWNER");
    const first = await setSilverRate(owner, 250_00);
    made.rates.push(...(await db.silverRate.findMany({ where: { setById: owner.id }, select: { id: true } })).map((r) => r.id));
    expect(first.changed).toBeGreaterThanOrEqual(0);
    const p = await create(owner, { line: "SILVER", categoryId: silverCat.id, pricingMode: "SILVER_RATE", makingCharge: "1000" }, [{ weight: "4.2", stock: "1" }]);
    // 4.2 g x Rs 250 + Rs 1,000 = Rs 2,050, rounded up to Rs 2,050.
    expect(p.variants[0].priceMinor).toBe(2_050_00);
    await setSilverRate(owner, 300_00);
    made.rates.push(...(await db.silverRate.findMany({ where: { setById: owner.id }, select: { id: true } })).map((r) => r.id));
    // 4.2 x 300 + 1,000 = Rs 2,260, rounded up to Rs 2,300.
    expect((await db.variant.findUniqueOrThrow({ where: { id: p.variants[0].id } })).priceMinor).toBe(2_300_00);
  });
});

describe("staff accounts", () => {
  it("never leaves the store without an active Owner", async () => {
    // Make this run's owner the only active one for the length of the test.
    const others = await db.staffUser.findMany({ where: { role: "OWNER", isActive: true }, select: { id: true } });
    await db.staffUser.updateMany({ where: { id: { in: others.map((o) => o.id) } }, data: { isActive: false } });
    try {
      const a = await staff("OWNER");
      const b = await staff("OWNER");
      await setActive(a, b.id, false); // fine: a is still an owner
      await expect(changeRole(b, a.id, "MANAGER")).rejects.toBeInstanceOf(StaffError); // b is inactive, a is the last owner
      await expect(setActive(a, a.id, false)).rejects.toThrow(/your own account/);
    } finally {
      await db.staffUser.updateMany({ where: { id: { in: others.map((o) => o.id) } }, data: { isActive: true } });
    }
  });

  it("gives new and reset staff a one-time password, and a reset clears 2FA and sessions", async () => {
    const owner = await staff("OWNER");
    const { user, password } = await addStaff(owner, { name: "New Uploader", email: `it-${run}-new@zivan.test`, role: "UPLOADER" });
    made.staff.push(user.id);
    expect(password).toMatch(/^[\w]{4}-[\w]{4}-[\w]{4}-[\w]{4}$/);
    await expect(addStaff(owner, { name: "Dup", email: `it-${run}-new@zivan.test`, role: "PACKER" })).rejects.toThrow(/already has that email/);
    await db.staffUser.update({ where: { id: user.id }, data: { twoFactorEnabled: true } });
    await db.staffSession.create({ data: { userId: user.id, token: `it-${run}`, expiresAt: new Date(Date.now() + 60_000) } });
    const reset = await resetSignIn(owner, user.id);
    expect(reset.password).not.toBe(password);
    expect(await db.staffSession.count({ where: { userId: user.id } })).toBe(0);
    expect((await db.staffUser.findUniqueOrThrow({ where: { id: user.id } })).twoFactorEnabled).toBe(false);
  });
});
