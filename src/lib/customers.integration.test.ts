import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { autoTags, CUSTOMER_FILTERS, parseCustomerQuery, type CustomerQuery } from "./customers";
import { customerCounts, customerDataExport, CustomerError, customersForExport, eraseCustomer, getCustomer, listCustomers, setCustomerTags } from "./admin/customers";
import { setCodBlocked } from "./admin/orders";
import type { OrderStatus } from "@/generated/prisma/client";
import type { Staff } from "./staff/session";

/**
 * Customers against a real Postgres: figures straight from orders, the SQL filters agreeing with
 * the pure tag rules, staff tags with a version check, a data request and erasure. Every customer
 * here carries this run's token in its name, so searches see only this run's rows.
 */

const run = randomBytes(4).toString("hex");
const ids: string[] = [];
const staffIds: string[] = [];
let owner: Staff;
let manager: Staff;
let uploader: Staff;

async function staffOf(role: Staff["role"]): Promise<Staff> {
  const s = await db.staffUser.create({ data: { email: `cust-${role.toLowerCase()}-${run}@zivan.test`, name: `Customer tester ${role}`, role } });
  staffIds.push(s.id);
  return { id: s.id, email: s.email, name: s.name, role, twoFactorEnabled: true };
}

function phone() {
  return `+923${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
}

/** A customer with one order per status given, each worth `each` paisa. */
async function customer(name: string, statuses: OrderStatus[], each = 20_000_00, extra: { codBlocked?: boolean; refusalCount?: number } = {}) {
  const p = phone();
  const c = await db.customer.create({
    data: {
      phone: p,
      name: `${name} ${run}`,
      email: `${name.toLowerCase().replace(/\W/g, "")}-${run}@example.test`,
      ...extra,
      addresses: { create: { name: `${name} ${run}`, phone: p, line1: "House 5, Street 9", city: "Lahore" } },
    },
  });
  ids.push(c.id);
  for (const [i, status] of statuses.entries()) {
    await db.order.create({
      data: {
        customerId: c.id,
        status,
        shipName: `${name} ${run}`,
        shipPhone: p,
        shipLine1: "House 5, Street 9",
        shipCity: i === statuses.length - 1 ? "Karachi" : "Lahore",
        subtotalMinor: each,
        totalMinor: each,
        giftNote: "Happy birthday",
        customerNote: "Call before coming",
        createdAt: new Date(Date.now() - (statuses.length - i) * 3_600_000),
        items: { create: { sku: `IT-${run}`, name: "Test ring", line: "SILVER", unitPriceMinor: each, quantity: 1, lineTotalMinor: each } },
      },
    });
  }
  return c;
}

let loyal: Awaited<ReturnType<typeof customer>>;
let refuser: Awaited<ReturnType<typeof customer>>;
let fresh: Awaited<ReturnType<typeof customer>>;
let regular: Awaited<ReturnType<typeof customer>>;

beforeAll(async () => {
  [owner, manager, uploader] = await Promise.all([staffOf("OWNER"), staffOf("MANAGER"), staffOf("UPLOADER")]);
  // 3 delivered at Rs 20,000 (one refunded Rs 5,000), one refused, one cancelled, one on the way.
  loyal = await customer("Loyal", ["DELIVERED", "CASH_RECEIVED", "DELIVERED", "RETURNED_TO_ORIGIN", "CANCELLED", "BOOKED"]);
  const first = await db.order.findFirstOrThrow({ where: { customerId: loyal.id, status: "DELIVERED" } });
  await db.exchange.create({ data: { orderId: first.id, isRefund: true, status: "COMPLETED", reason: "Did not suit me", creditMinor: 5_000_00, refundMinor: 5_000_00, refundedAt: new Date() } });
  // Two refused parcels, but staff switched cash on delivery back on (refusals forgiven).
  refuser = await customer("Refuser", ["RETURNED_TO_ORIGIN", "RETURNED_TO_ORIGIN"], 3_000_00);
  fresh = await customer("Fresh", ["NEW"], 4_000_00);
  regular = await customer("Regular", ["DELIVERED", "DELIVERED"], 2_000_00);
});

afterAll(async () => {
  await db.order.deleteMany({ where: { customerId: { in: ids } } });
  await db.customer.deleteMany({ where: { id: { in: ids } } });
  await db.auditLog.deleteMany({ where: { staffId: { in: staffIds } } });
  await db.staffUser.deleteMany({ where: { id: { in: staffIds } } });
  await db.$disconnect();
});

const q = (over: Partial<CustomerQuery> = {}): CustomerQuery => ({ ...parseCustomerQuery({}), q: run, ...over });

describe("figures", () => {
  it("come straight from orders: delivered less refunds, success out of finished orders", async () => {
    const c = await getCustomer(loyal.id);
    expect(c).not.toBeNull();
    expect(c).toMatchObject({ orders: 6, delivered: 3, refused: 1, cancelled: 1, open: 1, spentMinor: 55_000_00, city: "Karachi" });
    expect(c!.orderList).toHaveLength(6);
    expect(c!.addresses).toHaveLength(1);
    expect(autoTags(c!)).toEqual(["VIP", "Repeat"]);
  });

  it("a refuser whose refusals were forgiven is still risky by success rate", async () => {
    const c = await getCustomer(refuser.id);
    expect(c).toMatchObject({ orders: 2, delivered: 0, refused: 2, spentMinor: 0 });
    expect(autoTags(c!)).toEqual(["Risky"]);
  });

  it("an unknown id is null", async () => {
    expect(await getCustomer("cl0000000000000000000000")).toBeNull();
  });
});

describe("list", () => {
  it("finds this run's customers by name, sorted by money spent", async () => {
    const { rows, total } = await listCustomers(q({ sort: "spent" }));
    expect(total).toBe(4);
    expect(rows[0].id).toBe(loyal.id);
    expect(rows[1].id).toBe(regular.id);
  });

  it("finds by mobile number in any spelling, and by part of it", async () => {
    const local = `0${loyal.phone.slice(3, 6)} ${loyal.phone.slice(6)}`;
    expect((await listCustomers(q({ q: local }))).rows.map((r) => r.id)).toEqual([loyal.id]);
    expect((await listCustomers(q({ q: loyal.phone }))).rows.map((r) => r.id)).toEqual([loyal.id]);
    expect((await listCustomers(q({ q: loyal.phone.slice(-7) }))).rows.map((r) => r.id)).toContain(loyal.id);
  });

  it("finds the last digits of a number when they start with 0, as well as the start of a local number", async () => {
    // +923xx 0xxxxxx: the last seven digits start with 0, like the start of a local number would.
    const tail = `0${String(Math.floor(Math.random() * 1e6)).padStart(6, "0")}`;
    const phone = `+92345${String(Math.floor(Math.random() * 1e2)).padStart(2, "0")}${tail}`;
    const c = await db.customer.create({ data: { phone, name: null } });
    ids.push(c.id);
    expect((await listCustomers(q({ q: tail }))).rows.map((r) => r.id)).toContain(c.id);
    expect((await listCustomers(q({ q: `0345${phone.slice(6, 8)}` }))).rows.map((r) => r.id)).toContain(c.id);
  });

  it("treats search text as text, never as SQL or wildcards", async () => {
    for (const text of ["%", "_", "' OR 1=1 --", `${run}%`, "\\"]) {
      const { rows } = await listCustomers(q({ q: text }));
      expect(rows.every((r) => r.name?.includes(text) || r.phone.includes(text))).toBe(true);
    }
  });

  it("each filter in SQL agrees with the tag rules", async () => {
    const all = (await listCustomers(q())).rows;
    for (const filter of CUSTOMER_FILTERS) {
      const got = new Set((await listCustomers(q({ filter }))).rows.map((r) => r.id));
      const want = all.filter((r) => {
        const tags = autoTags(r);
        if (filter === "vip") return tags.includes("VIP");
        if (filter === "repeat") return tags.includes("Repeat");
        if (filter === "risky") return tags.includes("Risky");
        if (filter === "blocked") return r.codBlocked;
        return true;
      });
      expect([...got].sort(), filter).toEqual(want.map((r) => r.id).sort());
    }
  });

  it("counts every filter", async () => {
    const counts = await customerCounts();
    expect(counts.all).toBeGreaterThanOrEqual(4);
    expect(counts.vip).toBeGreaterThanOrEqual(1);
    expect(counts.risky).toBeGreaterThanOrEqual(1);
  });

  it("a page past the end shows the last page", async () => {
    const res = await listCustomers(q({ page: 50 }));
    expect(res.page).toBe(1);
    expect(res.rows).toHaveLength(4);
  });
});

describe("staff tags", () => {
  it("saves, is audited, and filters the list", async () => {
    const before = await db.customer.findUniqueOrThrow({ where: { id: regular.id } });
    await setCustomerTags(manager, regular.id, `Wholesale ${run.slice(0, 4)}, wholesale ${run.slice(0, 4)}`, before.updatedAt.toISOString());
    const after = await db.customer.findUniqueOrThrow({ where: { id: regular.id } });
    expect(after.tags).toEqual([`Wholesale ${run.slice(0, 4)}`]);
    expect(await db.auditLog.count({ where: { staffId: manager.id, action: "customer.tags", entityId: regular.id } })).toBe(1);
    const { rows } = await listCustomers(q({ q: "", tag: `Wholesale ${run.slice(0, 4)}` }));
    expect(rows.map((r) => r.id)).toEqual([regular.id]);
  });

  it("refuses a stale form, the shop's own tags, and roles without access", async () => {
    await expect(setCustomerTags(manager, regular.id, "Bridal", new Date(0).toISOString())).rejects.toThrow(/changed this customer/);
    const now = await db.customer.findUniqueOrThrow({ where: { id: regular.id } });
    await expect(setCustomerTags(manager, regular.id, "VIP", now.updatedAt.toISOString())).rejects.toBeInstanceOf(CustomerError);
    await expect(setCustomerTags(uploader, regular.id, "Bridal", now.updatedAt.toISOString())).rejects.toThrow(/role/);
  });
});

describe("data requests", () => {
  it("a copy of the customer's data holds their details and orders, and is audited", async () => {
    const data = await customerDataExport(owner, loyal.id);
    expect(data.customer.phone).toBe(loyal.phone);
    expect(data.customer.orders).toHaveLength(6);
    expect(data.customer.addresses).toHaveLength(1);
    // Its orders were made within the same moment, so which one holds the refund is not fixed.
    expect(data.customer.orders.flatMap((o) => o.exchanges.map((e) => e.reason))).toEqual(["Did not suit me"]);
    expect(await db.auditLog.count({ where: { staffId: owner.id, action: "customer.dataExport", entityId: loyal.id } })).toBe(1);
  });

  it("is Owner only, like the full list download", async () => {
    await expect(customerDataExport(manager, loyal.id)).rejects.toThrow(/role/);
    await expect(customersForExport(manager)).rejects.toThrow(/role/);
    const rows = await customersForExport(owner);
    expect(rows.some((r) => r.id === loyal.id)).toBe(true);
  });

  it("erasing needs the number typed again and no order on the way", async () => {
    await expect(eraseCustomer(owner, loyal.id, "03000000000")).rejects.toThrow(/Type the customer/);
    await expect(eraseCustomer(owner, loyal.id, loyal.phone)).rejects.toThrow(/still on the way/);
    await expect(eraseCustomer(manager, loyal.id, loyal.phone)).rejects.toThrow(/role/);
  });

  it("erases personal details but keeps amounts and city", async () => {
    await db.order.updateMany({ where: { customerId: loyal.id, status: "BOOKED" }, data: { status: "DELIVERED" } });
    const orderIds = (await db.order.findMany({ where: { customerId: loyal.id }, select: { id: true } })).map((o) => o.id);
    const staffNote = await db.orderNote.create({ data: { orderId: orderIds[0], staffId: owner.id, body: "Lives near the mosque" } });
    const local = `0${loyal.phone.slice(3)}`;
    const { email } = await db.customer.findUniqueOrThrow({ where: { id: loyal.id }, select: { email: true } });
    const signup = await db.newsletterSignup.create({ data: { email: email! } });
    // A checkout saved for a WhatsApp bag reminder under this number.
    const reminder = await db.abandonedCheckout.create({ data: { cartId: crypto.randomUUID(), phone: loyal.phone, firstName: "Loyal", lines: [], consentAt: new Date() } });
    const exported = await customerDataExport(owner, loyal.id);
    expect(exported.customer.newsletter.map((n) => n.email)).toEqual([email]);
    expect(exported.customer.bagReminders).toMatchObject([{ firstName: "Loyal", status: "PENDING" }]);

    const result = await eraseCustomer(owner, loyal.id, local);
    expect(await db.newsletterSignup.findUnique({ where: { id: signup.id } })).toBeNull();
    expect(await db.abandonedCheckout.findUnique({ where: { id: reminder.id } })).toBeNull();
    expect(result).toEqual({ orders: 6, keptPhone: false });

    const c = await db.customer.findUniqueOrThrow({ where: { id: loyal.id }, include: { addresses: true } });
    expect(c).toMatchObject({ name: null, email: null, phone: `erased:${loyal.id}`, tags: [] });
    expect(c.erasedAt).not.toBeNull();
    expect(c.addresses).toHaveLength(0);
    const orders = await db.order.findMany({ where: { customerId: loyal.id } });
    for (const o of orders) {
      expect(o).toMatchObject({ shipName: "Erased", shipPhone: "", shipLine1: "Erased", shipLine2: null, giftNote: null, customerNote: null });
      expect(o.totalMinor).toBe(20_000_00);
      expect(["Lahore", "Karachi"]).toContain(o.shipCity);
    }
    expect(await db.orderNote.findUnique({ where: { id: staffNote.id } })).toBeNull();
    expect((await db.exchange.findFirstOrThrow({ where: { orderId: { in: orderIds } } })).refundMinor).toBe(5_000_00);
    expect((await db.exchange.findFirstOrThrow({ where: { orderId: { in: orderIds } } })).reason).toBe("Erased");
    expect(await db.auditLog.count({ where: { action: "customer.erase", entityId: loyal.id } })).toBe(1);

    // Gone from the list and searches, the page says it was erased, and it cannot be erased or tagged again.
    expect((await listCustomers(q())).rows.map((r) => r.id)).not.toContain(loyal.id);
    expect((await getCustomer(loyal.id))?.erasedAt).not.toBeNull();
    await expect(eraseCustomer(owner, loyal.id, local)).rejects.toThrow(/erased/);
    await expect(setCustomerTags(manager, loyal.id, "x", c.updatedAt.toISOString())).rejects.toThrow(/erased/);
  });

  it("a number with cash on delivery switched off stays on that list, and leaves it when switched back on", async () => {
    const blocked = await customer("Blocked", ["RETURNED_TO_ORIGIN"], 1_000_00, { codBlocked: true, refusalCount: 2 });
    const used = await db.discount.create({ data: { name: `IT used ${run}`, code: `ITU${run}`.toUpperCase().slice(0, 20), kind: "PERCENT", value: 10_00, isActive: false } });
    const blockedOrder = await db.order.findFirstOrThrow({ where: { customerId: blocked.id } });
    await db.discountRedemption.create({ data: { discountId: used.id, orderId: blockedOrder.id, phone: blocked.phone, amountMinor: 100_00 } });
    expect(await eraseCustomer(owner, blocked.id, blocked.phone)).toEqual({ orders: 1, keptPhone: true });
    const kept = await db.customer.findUniqueOrThrow({ where: { id: blocked.id } });
    expect(kept).toMatchObject({ phone: blocked.phone, codBlocked: true, name: null, email: null });
    expect((await db.order.findFirstOrThrow({ where: { customerId: blocked.id } })).shipPhone).toBe(blocked.phone);

    await setCodBlocked(manager, blocked.id, false);
    const freed = await db.customer.findUniqueOrThrow({ where: { id: blocked.id } });
    expect(freed).toMatchObject({ phone: `erased:${blocked.id}`, codBlocked: false });
    expect((await db.order.findFirstOrThrow({ where: { customerId: blocked.id } })).shipPhone).toBe("");
    // The discount use kept the number for the same reason; it goes from there too.
    expect((await db.discountRedemption.findUniqueOrThrow({ where: { orderId: blockedOrder.id } })).phone).toBe(`erased:${blocked.id}`);
    await db.discountRedemption.deleteMany({ where: { discountId: used.id } });
    await db.discount.delete({ where: { id: used.id } });
  });
});

it("fresh customers have no finished orders and no tags", async () => {
  const c = await getCustomer(fresh.id);
  expect(c).toMatchObject({ orders: 1, open: 1, delivered: 0 });
  expect(autoTags(c!)).toEqual([]);
});
