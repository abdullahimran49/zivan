import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { advanceToRefund, cancelByCustomer, recordAdvance, moveOrder, OrderError, refundAdvance, waiveAdvance } from "./admin/orders";
import { db } from "./db";
import { ADVANCE_PROVIDER, CheckoutError, placeCodOrder, priceLines, totalsFor } from "./orders";
import { RISK_RULES } from "./risk";
import { getStoreSettings, SETTING_KEYS } from "./settings";
import type { Staff } from "./staff/session";
import { defaultCod } from "./store-settings";

/**
 * Risk scores, advance delivery fees and the COD order limit against a real Postgres. Everything
 * created here is removed afterwards, and the COD rules are put back as they were.
 */

const run = randomBytes(4).toString("hex");
const made = { staff: [] as string[], products: [] as string[], phones: [] as string[] };
let categoryId = "";
let savedRules: unknown = undefined;

beforeAll(async () => {
  categoryId = (await db.category.create({ data: { line: "SILVER", slug: `rk-${run}`, name: `Risk ${run}` } })).id;
  savedRules = (await db.setting.findUnique({ where: { key: SETTING_KEYS.cod } }))?.value;
});

afterAll(async () => {
  if (savedRules === undefined) await db.setting.deleteMany({ where: { key: SETTING_KEYS.cod } });
  else await db.setting.update({ where: { key: SETTING_KEYS.cod }, data: { value: savedRules as object } });
  await db.order.deleteMany({ where: { shipPhone: { in: made.phones } } });
  await db.address.deleteMany({ where: { phone: { in: made.phones } } });
  await db.customer.deleteMany({ where: { phone: { in: made.phones } } });
  await db.product.deleteMany({ where: { id: { in: made.products } } });
  await db.category.delete({ where: { id: categoryId } });
  await db.auditLog.deleteMany({ where: { staffId: { in: made.staff } } });
  await db.orderNote.deleteMany({ where: { staffId: { in: made.staff } } });
  await db.staffUser.deleteMany({ where: { id: { in: made.staff } } });
  await db.$disconnect();
});

async function owner(): Promise<Staff> {
  const u = await db.staffUser.create({ data: { email: `rk-${run}-${randomBytes(3).toString("hex")}@zivan.test`, name: "RK Owner", role: "OWNER", twoFactorEnabled: true } });
  made.staff.push(u.id);
  return { id: u.id, name: u.name, email: u.email, role: "OWNER", twoFactorEnabled: true };
}

function phone() {
  const p = `+923${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
  made.phones.push(p);
  return p;
}

async function setRules(rules: Partial<typeof defaultCod>) {
  const value = { ...defaultCod, ...rules };
  await db.setting.upsert({ where: { key: SETTING_KEYS.cod }, update: { value }, create: { key: SETTING_KEYS.cod, value } });
}

/** A live Silver piece at `priceMinor`, and an order for one of it. */
async function order(p: string, priceMinor = 2_000_00, address: { line1: string; area?: string } = { line1: "House 7, Street 3", area: "Gulberg" }) {
  const slug = `rk-${run}-${randomBytes(3).toString("hex")}`;
  const product = await db.product.create({
    data: { line: "SILVER", categoryId, slug, name: `Piece ${slug}`, status: "LIVE", variants: { create: { sku: slug.toUpperCase(), priceMinor, stock: 3, isDefault: true } } },
    include: { variants: true },
  });
  made.products.push(product.id);
  const lines = [{ variantId: product.variants[0].id, quantity: 1 }];
  const total = totalsFor(await priceLines(lines), await getStoreSettings()).totalMinor;
  const placed = await placeCodOrder({ cartId: randomUUID(), lines, expectedTotalMinor: total, shopper: { name: "Risk Test", phone: p, city: "Lahore", ...address, giftWrap: false } });
  return { ...placed, variantId: product.variants[0].id, total };
}

const saved = (id: string) => db.order.findUniqueOrThrow({ where: { id }, include: { payments: { orderBy: { method: "asc" } }, history: true } });

describe("risk at checkout", () => {
  it("scores a first order with a full address as low risk, with no advance", async () => {
    await setRules({});
    const o = await order(phone());
    const row = await saved(o.id);
    expect(row.riskScore).toBe(RISK_RULES.firstOrder);
    expect(row.riskReasons).toEqual(["First order from this number"]);
    expect(row.advanceMinor).toBe(0);
    expect(row.payments).toMatchObject([{ method: "COD", amountMinor: o.total }]);
  });

  it("asks a number with past refusals for the advance, and takes it off the cash to collect", async () => {
    await setRules({});
    const p = phone();
    await db.customer.create({ data: { phone: p, name: "Refuser", refusalCount: 2 } });
    const o = await order(p, 2_000_00, { line1: "Near the market" });
    const row = await saved(o.id);
    expect(row.riskScore).toBeGreaterThanOrEqual(RISK_RULES.highFrom);
    expect(row.riskReasons).toContain("Refused 2 parcels before");
    expect(row.advanceMinor).toBe(defaultCod.advanceFeeMinor);
    expect(row.payments).toMatchObject([
      { method: "COD", status: "PENDING", amountMinor: o.total - defaultCod.advanceFeeMinor },
      { method: "BANK_TRANSFER", status: "PENDING", amountMinor: defaultCod.advanceFeeMinor, provider: ADVANCE_PROVIDER },
    ]);
    expect(row.history[0].note).toMatch(/Advance asked: high-risk order/);
  });

  it("asks large Silver orders for the advance, and nothing when advances are off", async () => {
    await setRules({ advanceSilverFromMinor: 1_500_00 });
    expect((await saved((await order(phone())).id)).advanceMinor).toBe(defaultCod.advanceFeeMinor);
    await setRules({ advanceFeeMinor: 0, advanceSilverFromMinor: 1_500_00 });
    expect((await saved((await order(phone())).id)).advanceMinor).toBe(0);
  });

  it("refuses cash on delivery above the order limit and leaves the stock alone", async () => {
    await setRules({ maxCodOrderMinor: 1_000_00 });
    const p = phone();
    const err = await order(p).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CheckoutError);
    expect((err as CheckoutError).code).toBe("cod-limit");
    expect(await db.order.count({ where: { shipPhone: p } })).toBe(0);
    await setRules({});
  });
});

describe("the advance on the orders desk", () => {
  async function risky() {
    await setRules({ advanceFromScore: 30 });
    const p = phone();
    await db.customer.create({ data: { phone: p, name: "Risky", refusalCount: 1 } });
    return order(p);
  }

  it("will not confirm until the advance is recorded, then confirms", async () => {
    const staff = await owner();
    const o = await risky();
    await expect(moveOrder(staff, o.id, "confirm")).rejects.toThrow(/waiting for its advance/);
    await expect(recordAdvance(staff, o.id, "  ")).rejects.toThrow(OrderError);
    await recordAdvance(staff, o.id, "JazzCash 8841");
    await moveOrder(staff, o.id, "confirm");
    const row = await saved(o.id);
    expect(row.status).toBe("CONFIRMED");
    expect(row.payments.find((x) => x.provider === ADVANCE_PROVIDER)).toMatchObject({ status: "PAID", reference: "JazzCash 8841" });
    await expect(recordAdvance(staff, o.id, "again")).rejects.toThrow(/waits for confirmation/);
  });

  it("waives the advance: the rider collects the whole total", async () => {
    const staff = await owner();
    const o = await risky();
    await waiveAdvance(staff, o.id, "Known customer, confirmed on a call");
    const row = await saved(o.id);
    expect(row.advanceMinor).toBe(0);
    expect(row.payments).toMatchObject([{ method: "COD", amountMinor: o.total }]);
    await moveOrder(staff, o.id, "confirm");
    await expect(waiveAdvance(staff, o.id, "again")).rejects.toThrow(OrderError);
  });

  it("flags a received advance for refund when the order is cancelled, and records the refund once", async () => {
    const staff = await owner();
    const o = await risky();
    await expect(refundAdvance(staff, o.id, "TX1")).rejects.toThrow(/Only a cancelled order/);
    await recordAdvance(staff, o.id, "JazzCash 7001");
    // The customer paid, then tapped Cancel on WhatsApp.
    expect(await cancelByCustomer(o.id)).toMatchObject({ cancelled: true });
    let row = await saved(o.id);
    let advance = row.payments.find((x) => x.provider === ADVANCE_PROVIDER);
    expect(advance?.status).toBe("PAID");
    expect(advanceToRefund(row, advance)).toBe(true);

    await expect(refundAdvance(staff, o.id, " ")).rejects.toThrow(/reference/);
    await refundAdvance(staff, o.id, "Refund TX 4410");
    row = await saved(o.id);
    advance = row.payments.find((x) => x.provider === ADVANCE_PROVIDER);
    expect(advance).toMatchObject({ status: "REFUNDED" });
    expect(advance?.reference).toContain("Refund TX 4410");
    expect(advanceToRefund(row, advance)).toBe(false);
    expect(await db.auditLog.count({ where: { entityId: o.id, action: "order.advanceRefunded" } })).toBe(1);
    await expect(refundAdvance(staff, o.id, "again")).rejects.toThrow(/no received advance/);
  });

  it("keeps the advance of a parcel that came back (it covers the courier's fee)", () => {
    expect(advanceToRefund({ status: "RETURNED_TO_ORIGIN" }, { status: "PAID" })).toBe(false);
    expect(advanceToRefund({ status: "CANCELLED" }, { status: "PENDING" })).toBe(false);
    expect(advanceToRefund({ status: "CANCELLED" }, null)).toBe(false);
  });

  it("books the courier for the cash left after the advance", async () => {
    const staff = await owner();
    const o = await risky();
    await recordAdvance(staff, o.id, "Bank ref 99");
    await moveOrder(staff, o.id, "confirm");
    await moveOrder(staff, o.id, "pack");
    await moveOrder(staff, o.id, "book", { courier: "postex", trackingNumber: "PX-555" });
    const shipment = await db.shipment.findFirstOrThrow({ where: { orderId: o.id } });
    expect(shipment.codAmountMinor).toBe(o.total - defaultCod.advanceFeeMinor);
  });
});
