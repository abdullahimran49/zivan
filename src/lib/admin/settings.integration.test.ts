import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "../db";
import { placeCodOrder, priceLines, totalsFor } from "../orders";
import { getStoreSettings, getTemplates } from "../settings";
import type { Staff } from "../staff/session";
import { defaultDelivery, defaultTemplates, type DeliverySettings } from "../store-settings";
import { getSettingForEdit, NEVER_SAVED, saveSetting } from "./settings";

/**
 * Settings writes and the delivery fee checkout charges, against a real Postgres. The setting rows
 * this touches are put back exactly as they were, so a developer's own settings survive the run.
 */

const run = randomBytes(4).toString("hex");
const KEYS = ["delivery", "shop", "whatsappTemplates", "deliveryFeeMinor", "freeShippingThresholdMinor", "reservationMinutes"];
let saved: Prisma.SettingGetPayload<object>[] = [];
let owner: Staff;
let categoryId = "";
const phones: string[] = [];
const products: string[] = [];

const zoneDelivery = (over: Partial<DeliverySettings> = {}): DeliverySettings => ({
  ...defaultDelivery,
  zones: [{ id: "itzone01", name: `IT ${run}`, cities: ["Skardu"], feeMinor: 400_00, days: { min: 4, max: 7 } }],
  ...over,
});
const version = async (section: "delivery" | "shop" | "templates") => (await getSettingForEdit(section)).version;

beforeAll(async () => {
  saved = await db.setting.findMany({ where: { key: { in: KEYS } } });
  await db.setting.deleteMany({ where: { key: { in: KEYS } } });
  const u = await db.staffUser.create({ data: { email: `it-settings-${run}@zivan.test`, name: "IT Owner", role: "OWNER", twoFactorEnabled: true } });
  owner = { id: u.id, name: u.name, email: u.email, role: "OWNER", twoFactorEnabled: true };
  categoryId = (await db.category.create({ data: { line: "FASHION", slug: `it-set-${run}`, name: `Integration ${run}` } })).id;
});

afterAll(async () => {
  await db.order.deleteMany({ where: { shipPhone: { in: phones } } });
  await db.address.deleteMany({ where: { phone: { in: phones } } });
  await db.customer.deleteMany({ where: { phone: { in: phones } } });
  await db.product.deleteMany({ where: { id: { in: products } } });
  await db.category.delete({ where: { id: categoryId } });
  await db.setting.deleteMany({ where: { key: { in: KEYS } } });
  for (const s of saved) await db.setting.create({ data: { key: s.key, value: s.value as Prisma.InputJsonValue } });
  await db.auditLog.deleteMany({ where: { staffId: owner.id } });
  await db.staffUser.delete({ where: { id: owner.id } });
  await db.$disconnect();
});

describe("saving settings", () => {
  it("reads the older separate settings until delivery is first saved, then folds them in", async () => {
    await db.setting.createMany({ data: [{ key: "deliveryFeeMinor", value: 300_00 }, { key: "reservationMinutes", value: 20 }] });
    expect(await getSettingForEdit("delivery")).toMatchObject({ version: NEVER_SAVED, value: { standardFeeMinor: 300_00, holdMinutes: 20 } });
    expect((await getStoreSettings()).deliveryFeeMinor).toBe(300_00);

    await saveSetting(owner, "delivery", zoneDelivery(), NEVER_SAVED);
    expect(await db.setting.count({ where: { key: { in: ["deliveryFeeMinor", "reservationMinutes"] } } })).toBe(0);
    const settings = await getStoreSettings();
    expect(settings).toMatchObject({ deliveryFeeMinor: 250_00, reservationMinutes: 15, delivery: zoneDelivery() });
    const audit = await db.auditLog.findFirst({ where: { staffId: owner.id, action: "settings.delivery" } });
    expect(audit).toMatchObject({ entity: "Setting", entityId: "delivery", before: { standardFeeMinor: 300_00 }, after: { zones: [{ cities: ["Skardu"] }] } });
  });

  it("refuses a save made from an out-of-date page, and lets exactly one of two saves at once through", async () => {
    const v = await version("delivery");
    await saveSetting(owner, "delivery", zoneDelivery({ holdMinutes: 20 }), v);
    await expect(saveSetting(owner, "delivery", zoneDelivery({ holdMinutes: 25 }), v)).rejects.toThrow(/Someone else saved/);
    const now = await version("delivery");
    const results = await Promise.allSettled([
      saveSetting(owner, "delivery", zoneDelivery({ holdMinutes: 30 }), now),
      saveSetting(owner, "delivery", zoneDelivery({ holdMinutes: 40 }), now),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await saveSetting(owner, "delivery", zoneDelivery(), await version("delivery"));
  });

  it("checks the value again whatever the caller did", async () => {
    const v = await version("delivery");
    await expect(saveSetting(owner, "delivery", { ...zoneDelivery(), standardFeeMinor: -1 }, v)).rejects.toThrow(/highlighted/);
    await expect(saveSetting(owner, "shop", { whatsapp: "javascript:alert(1)", email: "", instagram: "", returnAddress: "", hours: "" }, await version("shop"))).rejects.toThrow(/highlighted/);
    await expect(saveSetting(owner, "templates", { ...defaultTemplates, confirm: "{price}" }, await version("templates"))).rejects.toThrow(/highlighted/);
    expect(await version("delivery")).toBe(v);
  });

  it("saves shop info and templates, which the shop and order pages read", async () => {
    await saveSetting(owner, "shop", { whatsapp: "+923001234567", email: "hello@zivan.pk", instagram: "zivan.pk", returnAddress: "Shop 4\nLahore", hours: "" }, await version("shop"));
    expect((await getStoreSettings()).shop.whatsapp).toBe("+923001234567");
    await saveSetting(owner, "templates", { ...defaultTemplates, confirm: `Hello {name} ${run}` }, await version("templates"));
    expect((await getTemplates()).confirm).toBe(`Hello {name} ${run}`);
  });

  it("treats a stored value that no longer fits the rules as the defaults, without breaking checkout", async () => {
    await db.setting.update({ where: { key: "delivery" }, data: { value: { zones: "<script>" } } });
    expect((await getStoreSettings()).delivery).toEqual(defaultDelivery);
    await saveSetting(owner, "delivery", zoneDelivery(), await version("delivery"));
  });
});

describe("delivery fees at checkout", () => {
  async function piece() {
    const slug = `it-set-${run}-${randomBytes(3).toString("hex")}`;
    const product = await db.product.create({
      data: { line: "FASHION", categoryId, slug, name: `Test piece ${slug}`, status: "LIVE", variants: { create: { sku: slug.toUpperCase(), priceMinor: 100_000, stock: 5, isDefault: true } } },
      include: { variants: true },
    });
    products.push(product.id);
    return product.variants[0];
  }
  const shopper = (city: string) => {
    const phone = `+923${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
    phones.push(phone);
    return { name: "Test Shopper", phone, city, line1: "House 1, Street 2", giftWrap: false };
  };

  it("charges a zone city its fee, refuses the total worked out for another city, and freezes the fee on the order", async () => {
    const v = await piece();
    const lines = [{ variantId: v.id, quantity: 1 }];
    const settings = await getStoreSettings();
    const priced = await priceLines(lines);
    expect(totalsFor(priced, settings, "skardu").shippingMinor).toBe(400_00);
    expect(totalsFor(priced, settings, "Lahore").shippingMinor).toBe(250_00);

    // The shopper saw the standard fee but typed a zone city: nothing is saved.
    await expect(placeCodOrder({ cartId: randomUUID(), lines, expectedTotalMinor: 1_000_00 + 250_00, shopper: shopper("Skardu") })).rejects.toMatchObject({ code: "price-changed" });

    const placed = await placeCodOrder({ cartId: randomUUID(), lines, expectedTotalMinor: 1_000_00 + 400_00, shopper: shopper("skardu ") });
    expect(await db.order.findUniqueOrThrow({ where: { id: placed.id }, select: { shippingMinor: true, totalMinor: true } })).toEqual({ shippingMinor: 400_00, totalMinor: 1_400_00 });

    // A later fee change never touches the order.
    await saveSetting(owner, "delivery", zoneDelivery({ zones: [] }), await version("delivery"));
    expect(await db.order.findUniqueOrThrow({ where: { id: placed.id }, select: { shippingMinor: true } })).toEqual({ shippingMinor: 400_00 });
  });
});
