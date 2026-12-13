import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "../db";
import { placeCodOrder, priceLines, totalsFor } from "../orders";
import { getStoreSettings } from "../settings";
import type { Role } from "../staff/roles";
import type { Staff } from "../staff/session";
import { moveOrder } from "./orders";
import { PayoutError, previewPayout, recordPayout, type PayoutInput } from "./payouts";

/** Courier payouts against a real Postgres. Everything created here is removed afterwards. */

const run = randomBytes(4).toString("hex");
const made = { staff: [] as string[], products: [] as string[], phones: [] as string[], payouts: [] as string[] };
let categoryId = "";

beforeAll(async () => {
  categoryId = (await db.category.create({ data: { line: "FASHION", slug: `po-${run}`, name: `Payouts ${run}` } })).id;
});

afterAll(async () => {
  await db.shipment.updateMany({ where: { payoutId: { in: made.payouts } }, data: { payoutId: null } });
  await db.courierPayout.deleteMany({ where: { id: { in: made.payouts } } });
  await db.order.deleteMany({ where: { shipPhone: { in: made.phones } } });
  await db.address.deleteMany({ where: { phone: { in: made.phones } } });
  await db.customer.deleteMany({ where: { phone: { in: made.phones } } });
  await db.product.deleteMany({ where: { id: { in: made.products } } });
  await db.category.delete({ where: { id: categoryId } });
  await db.auditLog.deleteMany({ where: { staffId: { in: made.staff } } });
  await db.staffUser.deleteMany({ where: { id: { in: made.staff } } });
  await db.$disconnect();
});

async function staff(role: Role = "OWNER"): Promise<Staff> {
  const u = await db.staffUser.create({ data: { email: `po-${run}-${randomBytes(3).toString("hex")}@zivan.test`, name: `PO ${role}`, role, twoFactorEnabled: true } });
  made.staff.push(u.id);
  return { id: u.id, name: u.name, email: u.email, role, twoFactorEnabled: true };
}

const tracking = () => `IT${run}${randomBytes(3).toString("hex")}`.toUpperCase();

/** An order for one Rs 1,850 piece (Rs 2,100 with delivery), booked with PostEx and taken to `to`. */
async function parcel(by: Staff, to: "BOOKED" | "DELIVERED" | "RETURNED_TO_ORIGIN" = "DELIVERED") {
  const slug = `po-${run}-${randomBytes(3).toString("hex")}`;
  const product = await db.product.create({
    data: { line: "FASHION", categoryId, slug, name: `Piece ${slug}`, status: "LIVE", variants: { create: { sku: slug.toUpperCase(), priceMinor: 1_850_00, stock: 3, isDefault: true } } },
    include: { variants: true },
  });
  made.products.push(product.id);
  const p = `+923${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
  made.phones.push(p);
  const lines = [{ variantId: product.variants[0].id, quantity: 1 }];
  const total = totalsFor(await priceLines(lines), await getStoreSettings()).totalMinor;
  const o = await placeCodOrder({ cartId: randomUUID(), lines, expectedTotalMinor: total, shopper: { name: "Payout Test", phone: p, city: "Lahore", line1: "House 1, Street 2", area: "Gulberg", giftWrap: false } });
  const t = tracking();
  await moveOrder(by, o.id, "confirm");
  await moveOrder(by, o.id, "pack");
  await moveOrder(by, o.id, "book", { courier: "postex", trackingNumber: t });
  if (to === "DELIVERED") await moveOrder(by, o.id, "deliver");
  if (to === "RETURNED_TO_ORIGIN") await moveOrder(by, o.id, "return", { reason: "Refused at the door", refused: true });
  return { id: o.id, tracking: t, total };
}

const input = (report: string, amountMinor: number, reference = `CPR-${randomBytes(3).toString("hex")}`): PayoutInput => ({
  courier: "postex",
  reference,
  receivedOn: "2026-12-10",
  amountMinor,
  report,
});

async function record(by: Staff, i: PayoutInput) {
  const id = await recordPayout(by, i);
  made.payouts.push(id);
  return id;
}

describe("recording a payout", () => {
  it("settles delivered parcels and a return's fee, keeping fees and tax", async () => {
    const owner = await staff();
    const a = await parcel(owner);
    const b = await parcel(owner);
    const r = await parcel(owner, "RETURNED_TO_ORIGIN");
    const report = `Tracking\tCOD\tFee\tTax\n${a.tracking}\t2100\t180\t42\n${b.tracking.toLowerCase()}\t2,100\t180\t42\n${r.tracking}\t0\t150\t0`;
    // 4,200 cash − 510 fees − 84 tax
    const id = await record(owner, input(report, 3_606_00, "CPR-1"));

    const payout = await db.courierPayout.findUniqueOrThrow({ where: { id }, include: { shipments: true } });
    expect(payout).toMatchObject({ cashMinor: 4_200_00, feesMinor: 510_00, taxMinor: 84_00, amountMinor: 3_606_00 });
    expect(payout.shipments).toHaveLength(3);
    for (const o of [a, b]) {
      const saved = await db.order.findUniqueOrThrow({ where: { id: o.id }, include: { payments: true, shipments: true, history: { orderBy: { createdAt: "asc" } } } });
      expect(saved.status).toBe("CASH_RECEIVED");
      expect(saved.payments.find((p) => p.method === "COD")).toMatchObject({ status: "PAID", reference: "CPR-1" });
      expect(saved.shipments[0]).toMatchObject({ feeMinor: 180_00, withheldTaxMinor: 42_00, remittanceRef: "CPR-1" });
      expect(saved.history.at(-1)).toMatchObject({ to: "CASH_RECEIVED", note: "Courier payout CPR-1" });
    }
    const returned = await db.order.findUniqueOrThrow({ where: { id: r.id }, include: { shipments: true } });
    expect(returned.status).toBe("RETURNED_TO_ORIGIN");
    expect(returned.shipments[0]).toMatchObject({ feeMinor: 150_00, remittedAt: null, payoutId: id });
    expect(await db.auditLog.count({ where: { staffId: owner.id, action: "payout.record", entityId: id } })).toBe(1);
  });

  it("shows a preview without saving anything", async () => {
    const owner = await staff();
    const a = await parcel(owner);
    const check = await previewPayout(owner, input(`${a.tracking}, 2100, 180, 0`, 1_920_00));
    expect(check.problems).toEqual([]);
    expect(check.result?.differenceMinor).toBe(0);
    expect((await db.order.findUniqueOrThrow({ where: { id: a.id } })).status).toBe("DELIVERED");
  });

  it("saves nothing when a line is wrong or the money does not add up", async () => {
    const owner = await staff();
    const a = await parcel(owner);
    const inTransit = await parcel(owner, "BOOKED");
    await expect(record(owner, input(`${a.tracking}, 2100, 180\n${inTransit.tracking}, 2100, 180`, 3_840_00))).rejects.toThrow(/not marked delivered yet/);
    await expect(record(owner, input(`${a.tracking}, 2000, 180`, 1_820_00))).rejects.toThrow(/was to collect Rs 2,100/);
    await expect(record(owner, input(`${a.tracking}, 2100, 180`, 1_900_00))).rejects.toThrow(/does not add up/);
    expect((await db.order.findUniqueOrThrow({ where: { id: a.id } })).status).toBe("DELIVERED");
    expect(await db.shipment.count({ where: { trackingNumber: a.tracking, payoutId: { not: null } } })).toBe(0);
  });

  it("records a parcel, and a reference, only once", async () => {
    const owner = await staff();
    const a = await parcel(owner);
    const b = await parcel(owner);
    await record(owner, input(`${a.tracking}, 2100, 180`, 1_920_00, `CPR-ONCE-${run}`));
    await expect(record(owner, input(`${a.tracking}, 2100, 180`, 1_920_00))).rejects.toThrow(/settled in an earlier payout/);
    await expect(record(owner, input(`${b.tracking}, 2100, 180`, 1_920_00, `CPR-ONCE-${run}`))).rejects.toThrow(/already recorded/);
  });

  it("settles a parcel once when two payouts for it are saved at the same moment", async () => {
    const owner = await staff();
    const a = await parcel(owner);
    const results = await Promise.allSettled([record(owner, input(`${a.tracking}, 2100, 180`, 1_920_00)), record(owner, input(`${a.tracking}, 2100, 180`, 1_920_00))]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await db.courierPayout.count({ where: { shipments: { some: { trackingNumber: a.tracking } } } })).toBe(1);
  });

  it("is for Owners and Managers only, and checks the form's own fields", async () => {
    const packer = await staff("PACKER");
    await expect(previewPayout(packer, input("X", 0))).rejects.toThrow(PayoutError);
    const owner = await staff();
    const bad = await previewPayout(owner, { courier: "other", reference: "!", receivedOn: "2099-01-01", amountMinor: Number.NaN, report: "" });
    expect(bad.problems).toEqual([
      "Choose the courier.",
      "Enter the payout's reference from the courier, like CPR-48213 (up to 60 letters and numbers).",
      "Enter the day the money reached the bank.",
      "Enter the amount received, in rupees.",
      "Paste the courier's report: one parcel per line.",
    ]);
  });
});
