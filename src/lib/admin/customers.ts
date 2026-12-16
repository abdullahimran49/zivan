import "server-only";
import { removePhotoFiles } from "@/lib/media/photos";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { ORDER_RULES } from "@/lib/admin/order-flow";
import { CUSTOMER_RULES, parseStaffTags, phoneDigits, type CustomerFigures, type CustomerQuery } from "@/lib/customers";
import { normalisePkMobile } from "@/lib/pakistan";
import { audit } from "@/lib/staff/audit";
import { can } from "@/lib/staff/roles";
import type { Staff } from "@/lib/staff/session";

/**
 * Customers for the dashboard (Owner, Manager). Figures come straight from orders, so they can never
 * drift: spent is delivered orders less refunds paid, the success rate is delivered out of delivered
 * plus refused. Every query takes its values as parameters, never as SQL text.
 */

type Tx = Prisma.TransactionClient;
const TX = { maxWait: 10_000, timeout: 20_000 };
export const CUSTOMERS_PAGE_SIZE = 30;

export class CustomerError extends Error {}

const OPEN_STATUSES = ["NEW", "CONFIRMED", "PACKED", "BOOKED", "IN_TRANSIT"] as const;
const OPEN_EXCHANGES = ["REQUESTED", "APPROVED", "RECEIVED"] as const;

export type CustomerRow = CustomerFigures & {
  id: string;
  name: string | null;
  phone: string;
  tags: string[];
  city: string | null;
  lastOrderAt: Date | null;
  createdAt: Date;
  erasedAt: Date | null;
};

type RawRow = Omit<CustomerRow, "spentMinor" | "open"> & { spent: bigint; open: number };

const figures = Prisma.sql`
  SELECT c.id, c.name, c.phone, c.tags, c."codBlocked", c."refusalCount", c."createdAt", c."erasedAt",
         count(o.id)::int AS orders,
         count(o.id) FILTER (WHERE o.status IN ('DELIVERED', 'CASH_RECEIVED'))::int AS delivered,
         count(o.id) FILTER (WHERE o.status = 'RETURNED_TO_ORIGIN')::int AS refused,
         count(o.id) FILTER (WHERE o.status = 'CANCELLED')::int AS cancelled,
         count(o.id) FILTER (WHERE o.status IN ('NEW', 'CONFIRMED', 'PACKED', 'BOOKED', 'IN_TRANSIT'))::int AS open,
         (COALESCE(sum(o."totalMinor") FILTER (WHERE o.status IN ('DELIVERED', 'CASH_RECEIVED')), 0)
           - COALESCE((SELECT sum(e."refundMinor") FROM "Exchange" e JOIN "Order" r ON r.id = e."orderId"
                       WHERE r."customerId" = c.id AND e."refundedAt" IS NOT NULL), 0))::bigint AS spent,
         max(o."createdAt") AS "lastOrderAt",
         (SELECT l."shipCity" FROM "Order" l WHERE l."customerId" = c.id ORDER BY l."createdAt" DESC LIMIT 1) AS city
  FROM "Customer" c LEFT JOIN "Order" o ON o."customerId" = c.id`;

function toRow(r: RawRow): CustomerRow {
  return { ...r, spentMinor: Number(r.spent) };
}

/** The same tests as autoTags() in src/lib/customers.ts, in SQL, so filters page correctly. */
function filterSql(filter: CustomerQuery["filter"]) {
  const R = CUSTOMER_RULES;
  const risky = Prisma.sql`("codBlocked" OR "refusalCount" >= ${ORDER_RULES.refusalsToBlock - 1}
    OR (delivered + refused >= ${R.riskyMinFinished} AND delivered * 100 < ${Math.round(R.riskySuccessBelow * 100)} * (delivered + refused)))`;
  switch (filter) {
    case "vip":
      return Prisma.sql`(spent >= ${R.vipSpentMinor} OR delivered >= ${R.vipOrders})`;
    case "repeat":
      return Prisma.sql`delivered >= ${R.repeatOrders}`;
    case "risky":
      return risky;
    case "blocked":
      return Prisma.sql`"codBlocked"`;
    default:
      return Prisma.sql`TRUE`;
  }
}

const orderBy: Record<CustomerQuery["sort"], Prisma.Sql> = {
  recent: Prisma.sql`"lastOrderAt" DESC NULLS LAST, "createdAt" DESC, id`,
  spent: Prisma.sql`spent DESC, "lastOrderAt" DESC NULLS LAST, id`,
  orders: Prisma.sql`orders DESC, "lastOrderAt" DESC NULLS LAST, id`,
  name: Prisma.sql`lower(name) ASC NULLS LAST, id`,
};

function searchSql(q: string) {
  if (!q) return Prisma.sql`TRUE`;
  const full = normalisePkMobile(q);
  const digits = phoneDigits(q);
  const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
  const parts = [Prisma.sql`c.name ILIKE ${like}`, Prisma.sql`c.email ILIKE ${like}`];
  if (full) parts.push(Prisma.sql`c.phone = ${full}`);
  else if (digits) {
    parts.push(Prisma.sql`c.phone LIKE ${`%${digits}%`}`);
    // "0300 12…" is the start of a local number (stored as +92300 12…), but "0123456" can just as well be
    // the last digits of one: digits typed with a leading 0 are looked for both ways.
    const typed = q.replace(/[\s()+-]/g, "");
    if (typed !== digits) parts.push(Prisma.sql`c.phone LIKE ${`%${typed}%`}`);
  }
  return Prisma.sql`(${Prisma.join(parts, " OR ")})`;
}

export async function listCustomers(query: CustomerQuery) {
  const where = Prisma.sql`WHERE c."erasedAt" IS NULL AND ${searchSql(query.q)} ${query.tag ? Prisma.sql`AND ${query.tag} = ANY(c.tags)` : Prisma.empty}`;
  const base = Prisma.sql`WITH f AS (${figures} ${where} GROUP BY c.id) SELECT * FROM f WHERE ${filterSql(query.filter)}`;
  const [{ total }] = await db.$queryRaw<{ total: number }[]>`SELECT count(*)::int AS total FROM (${base}) x`;
  const pages = Math.max(1, Math.ceil(total / CUSTOMERS_PAGE_SIZE));
  const page = Math.min(query.page, pages);
  const rows = await db.$queryRaw<RawRow[]>`${base} ORDER BY ${orderBy[query.sort]} LIMIT ${CUSTOMERS_PAGE_SIZE} OFFSET ${(page - 1) * CUSTOMERS_PAGE_SIZE}`;
  return { rows: rows.map(toRow), total, page, pages };
}

/** Counts for the list's filter tabs. */
export async function customerCounts() {
  const [row] = await db.$queryRaw<Record<"all" | "vip" | "repeat" | "risky" | "blocked", number>[]>`
    WITH f AS (${figures} WHERE c."erasedAt" IS NULL GROUP BY c.id)
    SELECT count(*)::int AS "all",
           count(*) FILTER (WHERE ${filterSql("vip")})::int AS "vip",
           count(*) FILTER (WHERE ${filterSql("repeat")})::int AS "repeat",
           count(*) FILTER (WHERE ${filterSql("risky")})::int AS "risky",
           count(*) FILTER (WHERE "codBlocked")::int AS "blocked"
    FROM f`;
  return row;
}

/** Staff tags in use, for the tag filter. */
export async function tagsInUse() {
  const rows = await db.$queryRaw<{ tag: string; n: number }[]>`
    SELECT t AS tag, count(*)::int AS n FROM "Customer", unnest(tags) t WHERE "erasedAt" IS NULL GROUP BY t ORDER BY n DESC, t LIMIT 50`;
  return rows;
}

/** One customer with every order, for the customer page. */
export async function getCustomer(id: string) {
  const [raw] = await db.$queryRaw<RawRow[]>`${figures} WHERE c.id = ${id} GROUP BY c.id`;
  if (!raw) return null;
  const [customer, orders] = await Promise.all([
    db.customer.findUnique({ where: { id }, select: { email: true, updatedAt: true, addresses: { orderBy: { createdAt: "desc" } } } }),
    db.order.findMany({
      where: { customerId: id },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true,
        number: true,
        status: true,
        createdAt: true,
        totalMinor: true,
        shipCity: true,
        closedReason: true,
        discountCode: true,
        items: { select: { quantity: true } },
        exchanges: { select: { id: true, status: true, isRefund: true, refundMinor: true, refundedAt: true } },
      },
    }),
  ]);
  if (!customer) return null;
  return { ...toRow(raw), email: customer.email, updatedAt: customer.updatedAt, addresses: customer.addresses, orderList: orders };
}

export type CustomerDetail = NonNullable<Awaited<ReturnType<typeof getCustomer>>>;

/** Rows for the customer list download. Every customer, no paging (Owner only). */
export async function customersForExport(staff: Staff) {
  if (!can(staff.role, "customers.privacy")) throw new CustomerError("Your role cannot download customers.");
  const rows = await db.$queryRaw<RawRow[]>`${figures} WHERE c."erasedAt" IS NULL GROUP BY c.id ORDER BY "lastOrderAt" DESC NULLS LAST, c.id LIMIT 50000`;
  await db.auditLog.create({ data: { staffId: staff.id, action: "customers.export", entity: "Customer", entityId: "*", after: { rows: rows.length } } });
  return rows.map(toRow);
}

/** Locks the customer row and returns it, refusing erased customers. */
async function lockCustomer(tx: Tx, id: string) {
  const rows = await tx.$queryRaw<{ id: string; tags: string[]; updatedAt: Date; erasedAt: Date | null; phone: string; email: string | null; codBlocked: boolean }[]>`
    SELECT id, tags, "updatedAt", "erasedAt", phone, email, "codBlocked" FROM "Customer" WHERE id = ${id} FOR UPDATE`;
  const row = rows[0];
  if (!row) throw new CustomerError("This customer no longer exists.");
  if (row.erasedAt) throw new CustomerError("This customer's details were erased.");
  return row;
}

/** Replaces the staff tags. `version` is the updatedAt the form was drawn from (another tab may have saved since). */
export async function setCustomerTags(staff: Staff, id: string, raw: string, version: string) {
  if (!can(staff.role, "customers.view")) throw new CustomerError("Your role cannot change customers.");
  const parsed = parseStaffTags(raw);
  if ("error" in parsed) throw new CustomerError(parsed.error);
  await db.$transaction(async (tx) => {
    const row = await lockCustomer(tx, id);
    if (row.updatedAt.toISOString() !== version) throw new CustomerError("Someone else changed this customer just now. Reload to see their change.");
    await tx.customer.update({ where: { id }, data: { tags: parsed.tags } });
    await audit(tx, { staffId: staff.id, action: "customer.tags", entity: "Customer", entityId: id, before: { tags: row.tags }, after: { tags: parsed.tags } });
  }, TX);
}

/**
 * Everything the shop holds about one customer, for a request for a copy of their data. Staff notes
 * and the audit log are the shop's own records and are left out; the refund receipt is named, not attached.
 */
export async function customerDataExport(staff: Staff, id: string) {
  if (!can(staff.role, "customers.privacy")) throw new CustomerError("Your role cannot do this.");
  const customer = await db.customer.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
      tags: true,
      codBlocked: true,
      createdAt: true,
      erasedAt: true,
      addresses: { select: { name: true, phone: true, line1: true, line2: true, area: true, city: true, province: true, createdAt: true } },
      reviews: { select: { rating: true, title: true, body: true, createdAt: true, product: { select: { name: true } } } },
      orders: {
        orderBy: { createdAt: "asc" },
        select: {
          number: true,
          status: true,
          createdAt: true,
          shipName: true,
          shipPhone: true,
          shipLine1: true,
          shipLine2: true,
          shipArea: true,
          shipCity: true,
          shipProvince: true,
          subtotalMinor: true,
          discountMinor: true,
          shippingMinor: true,
          totalMinor: true,
          discountCode: true,
          giftWrap: true,
          giftNote: true,
          customerNote: true,
          items: { select: { name: true, variantLabel: true, quantity: true, unitPriceMinor: true, lineTotalMinor: true } },
          exchanges: { select: { isRefund: true, status: true, reason: true, wanted: true, createdAt: true, refundMinor: true, refundMethod: true, refundedAt: true } },
        },
      },
    },
  });
  if (!customer) throw new CustomerError("This customer no longer exists.");
  // Shopper accounts that placed or claimed this customer's orders, with what they saved.
  const accounts = await db.shopperAccount.findMany({
    where: { orders: { some: { customerId: id } } },
    select: {
      email: true,
      name: true,
      phone: true,
      createdAt: true,
      lastSignInAt: true,
      addresses: { select: { name: true, phone: true, line1: true, area: true, city: true, createdAt: true } },
      wishlist: { select: { createdAt: true, product: { select: { name: true } } } },
    },
  });
  const emails = [customer.email, ...accounts.map((a) => a.email)].filter((e): e is string => Boolean(e));
  const newsletter = emails.length ? await db.newsletterSignup.findMany({ where: { email: { in: emails } }, select: { email: true, source: true, createdAt: true } }) : [];
  // Checkouts saved for a WhatsApp bag reminder (with the shopper's consent), under this number.
  const bagReminders = customer.phone
    ? await db.abandonedCheckout.findMany({ where: { phone: customer.phone }, select: { firstName: true, lines: true, status: true, consentAt: true, remindedAt: true } })
    : [];
  await db.auditLog.create({ data: { staffId: staff.id, action: "customer.dataExport", entity: "Customer", entityId: id } });
  return {
    exportedAt: new Date().toISOString(),
    shop: "ZIVAN",
    note: "Money amounts are in paisa (100 paisa = Rs 1).",
    customer: {
      ...customer,
      reviews: customer.reviews.map((r) => ({ piece: r.product.name, rating: r.rating, title: r.title, body: r.body, createdAt: r.createdAt })),
      accounts: accounts.map((a) => ({ ...a, wishlist: a.wishlist.map((w) => ({ piece: w.product.name, addedAt: w.createdAt })) })),
      newsletter,
      bagReminders,
    },
  };
}

export const ERASED = "Erased";

/**
 * Erases a customer's personal details at their request. Kept: order numbers, pieces, amounts, dates,
 * statuses and the city (the shop's accounts and reports need them), refund records, and the audit
 * log. Removed: name, email, addresses, reviews, tags, staff notes, the text of exchange requests,
 * and shopper accounts that placed or claimed their orders; delivery names, phones and addresses on orders are replaced. A number with cash
 * on delivery switched off stays on that list (fraud prevention), with nothing else beside it.
 * Refused while an order or an exchange is still open. `confirm` must repeat the phone number.
 */
export async function eraseCustomer(staff: Staff, id: string, confirm: string) {
  if (!can(staff.role, "customers.privacy")) throw new CustomerError("Your role cannot do this.");
  const result = await db.$transaction(async (tx) => {
    const row = await lockCustomer(tx, id);
    if (normalisePkMobile(confirm) !== row.phone) throw new CustomerError("Type the customer's mobile number to confirm.");
    const open = await tx.order.count({ where: { customerId: id, status: { in: [...OPEN_STATUSES] } } });
    if (open > 0) throw new CustomerError(`This customer has ${open === 1 ? "an order" : `${open} orders`} still on the way. Erase once ${open === 1 ? "it is" : "they are"} delivered, cancelled or returned.`);
    const openExchanges = await tx.exchange.count({ where: { order: { customerId: id }, status: { in: [...OPEN_EXCHANGES] } } });
    if (openExchanges > 0) throw new CustomerError("This customer has an exchange or refund still open. Finish it first.");

    const keepPhone = row.codBlocked;
    const marker = `erased:${id}`;
    const orderIds = (await tx.order.findMany({ where: { customerId: id }, select: { id: true } })).map((o) => o.id);

    await tx.address.deleteMany({ where: { customerId: id } });
    // Shopper accounts that placed or claimed these orders go too (sessions, addresses, wishlist).
    const accountIds = (await tx.order.findMany({ where: { customerId: id, accountId: { not: null } }, select: { accountId: true }, distinct: ["accountId"] })).map((o) => o.accountId!);
    // Newsletter sign-ups under the customer's email or their accounts' emails.
    const accountEmails = accountIds.length ? (await tx.shopperAccount.findMany({ where: { id: { in: accountIds } }, select: { email: true } })).map((a) => a.email) : [];
    const emails = [row.email, ...accountEmails].filter((e): e is string => Boolean(e));
    if (emails.length) await tx.newsletterSignup.deleteMany({ where: { email: { in: emails } } });
    // Checkouts saved for a WhatsApp bag reminder under this number.
    await tx.abandonedCheckout.deleteMany({ where: { phone: row.phone } });
    if (accountIds.length) {
      await tx.order.updateMany({ where: { accountId: { in: accountIds } }, data: { accountId: null } });
      await tx.shopperAccount.deleteMany({ where: { id: { in: accountIds } } });
    }
    const photoKeys = (await tx.review.findMany({ where: { customerId: id }, select: { photoKeys: true } })).flatMap((r) => r.photoKeys);
    await tx.review.deleteMany({ where: { customerId: id } });
    await tx.order.updateMany({
      where: { customerId: id },
      data: { shipName: ERASED, shipPhone: keepPhone ? row.phone : "", shipLine1: ERASED, shipLine2: null, shipArea: null, shipProvince: null, giftNote: null, customerNote: null },
    });
    await tx.orderNote.deleteMany({ where: { orderId: { in: orderIds } } });
    await tx.orderStatusChange.updateMany({ where: { orderId: { in: orderIds }, note: { not: null } }, data: { note: null } });
    await tx.exchange.updateMany({ where: { orderId: { in: orderIds } }, data: { reason: ERASED, wanted: null, inspectionNote: null } });
    if (!keepPhone) await tx.discountRedemption.updateMany({ where: { orderId: { in: orderIds } }, data: { phone: marker } });
    await tx.customer.update({
      where: { id },
      data: { name: null, email: null, phone: keepPhone ? row.phone : marker, tags: [], phoneVerifiedAt: null, erasedAt: new Date() },
    });
    await audit(tx, { staffId: staff.id, action: "customer.erase", entity: "Customer", entityId: id, after: { orders: orderIds.length, accounts: accountIds.length, keptOnCodBlocklist: keepPhone } });
    return { orders: orderIds.length, keptPhone: keepPhone, photoKeys };
  }, TX);
  // Their review photos go once the rows are gone (a failed removal is logged, never undoes the erasure).
  await removePhotoFiles(result.photoKeys);
  return { orders: result.orders, keptPhone: result.keptPhone };
}

