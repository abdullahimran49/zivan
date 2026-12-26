import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { MAX_PER_LINE } from "./bag";
import { productHref, shapeFor, type JewelShape, type Line } from "./catalog-types";
import { db } from "./db";
import { advanceFor, scoreOrder } from "./risk";
import { getCodRules, getStoreSettings } from "./settings";
import { discountsFor } from "./discount-offers";
import { discountedTotals, type ShopperDiscount } from "./discounts";
import { optionTexts } from "./options";
import { codAllowed, deliveryFeeFor, type DeliverySettings } from "./store-settings";
import { queueMessage } from "./whatsapp/queue";

/**
 * Checkout on the server: pricing a bag from the database, holding stock while the shopper checks
 * out, and placing cash-on-delivery orders. Every stock change happens inside a transaction with a
 * conditional UPDATE, so two shoppers can never buy the same last piece.
 */

export type LineInput = { variantId: string; quantity: number };

export type PricedLine = {
  variantId: string;
  productId: string;
  sku: string;
  name: string;
  href: string;
  line: Line;
  /** Category slug, for collection rules (discounts that cover a collection). */
  category: string;
  shape: JewelShape;
  variantLabel: string | null;
  priceMinor: number;
  quantity: number;
  /** Units this shopper can buy now: free stock plus what their own checkout already holds. */
  available: number;
};

type Tx = Prisma.TransactionClient;

/** Checkout transactions touch a handful of rows; allow for a slow network to the database. */
const TX_OPTIONS = { maxWait: 10_000, timeout: 15_000 };

/** Drops malformed lines, merges duplicates and caps quantities. Never trust the browser's bag. */
export function cleanLines(input: unknown): LineInput[] {
  if (!Array.isArray(input)) return [];
  const merged = new Map<string, number>();
  for (const l of input.slice(0, 30)) {
    if (typeof l !== "object" || l === null) continue;
    const { variantId, quantity } = l as Record<string, unknown>;
    if (typeof variantId !== "string" || variantId.length > 64 || !Number.isInteger(quantity) || (quantity as number) < 1) continue;
    merged.set(variantId, Math.min((merged.get(variantId) ?? 0) + (quantity as number), MAX_PER_LINE));
  }
  return [...merged].map(([variantId, quantity]) => ({ variantId, quantity }));
}

/** Current prices and availability for a bag. Lines whose product is gone or not live are left out. */
export async function priceLines(lines: LineInput[], cartId?: string, tx: Tx | typeof db = db): Promise<PricedLine[]> {
  if (lines.length === 0) return [];
  const variants = await tx.variant.findMany({
    where: { id: { in: lines.map((l) => l.variantId) }, product: { status: "LIVE" } },
    include: { product: { include: { category: { select: { slug: true } } } } },
  });
  const held = cartId
    ? await tx.stockReservation.groupBy({ by: ["variantId"], where: { cartId, expiresAt: { gt: new Date() } }, _sum: { quantity: true } })
    : [];
  const ownHeld = new Map(held.map((h) => [h.variantId, h._sum.quantity ?? 0]));
  // What tells an option apart depends on the piece's other options ("Size 8", "Gold").
  const siblings = await tx.variant.findMany({
    where: { productId: { in: variants.map((v) => v.productId) } },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true, productId: true, size: true, colour: true },
  });
  const optionLabels = new Map<string, string | null>();
  for (const productId of new Set(siblings.map((s) => s.productId))) {
    const own = siblings.filter((s) => s.productId === productId);
    optionTexts(own).forEach((text, i) => optionLabels.set(own[i].id, text?.full ?? null));
  }

  return lines.flatMap((l) => {
    const v = variants.find((x) => x.id === l.variantId);
    if (!v) return [];
    const line: Line = v.product.line === "SILVER" ? "silver" : "fashion";
    return [
      {
        variantId: v.id,
        productId: v.productId,
        sku: v.sku,
        name: v.product.name,
        href: productHref({ line, category: v.product.category.slug, slug: v.product.slug }),
        line,
        category: v.product.category.slug,
        shape: shapeFor(v.product.category.slug),
        variantLabel: optionLabels.get(v.id) ?? null,
        priceMinor: v.priceMinor,
        quantity: l.quantity,
        available: Math.max(0, v.stock - v.reserved + (ownHeld.get(v.id) ?? 0)),
      },
    ];
  });
}

/** Subtotal, delivery and total. Delivery depends on the city (its zone); without one it is the standard fee. */
export function totalsFor(
  lines: Pick<PricedLine, "variantId" | "priceMinor" | "quantity">[],
  settings: { delivery: DeliverySettings },
  city?: string | null,
  discounts: ShopperDiscount[] = [],
) {
  const subtotalMinor = lines.reduce((sum, l) => sum + l.priceMinor * l.quantity, 0);
  // Free delivery from a set size is judged on the pieces' prices, before any discount.
  return discountedTotals(lines, deliveryFeeFor(subtotalMinor, city, settings.delivery), discounts);
}

/** Returns expired holds to stock. Runs inside checkout transactions and from the cron job. */
export async function releaseExpiredHolds(tx: Tx | typeof db = db) {
  return tx.$executeRaw`
    WITH gone AS (DELETE FROM "StockReservation" WHERE "expiresAt" <= now() RETURNING "variantId", quantity),
         sums AS (SELECT "variantId", SUM(quantity)::int AS q FROM gone GROUP BY "variantId")
    UPDATE "Variant" v SET reserved = v.reserved - sums.q FROM sums WHERE v.id = sums."variantId"`;
}

async function releaseCartHolds(tx: Tx, cartId: string) {
  return tx.$executeRaw`
    WITH gone AS (DELETE FROM "StockReservation" WHERE "cartId" = ${cartId} RETURNING "variantId", quantity),
         sums AS (SELECT "variantId", SUM(quantity)::int AS q FROM gone GROUP BY "variantId")
    UPDATE "Variant" v SET reserved = v.reserved - sums.q FROM sums WHERE v.id = sums."variantId"`;
}

/** One visitor (by hashed IP) may hold stock for at most this many checkouts at once, so nobody can make the shop look sold out. */
export const MAX_HELD_CHECKOUTS_PER_CLIENT = 3;

/** Serialises everything one checkout does, so a double click or two tabs cannot interleave. */
async function lockCheckout(tx: Tx, cartId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`checkout:${cartId}`}))`;
}

/**
 * Holds stock for a checkout for the store's reservation window (15 minutes by default). Replaces
 * any earlier hold for the same cart. Lines that cannot be held in full are held as far as possible
 * and reported, so the shopper can adjust before paying. Only live pieces are held. A visitor already
 * holding stock for several other checkouts gets no new hold (`limited`): they can still order, and
 * stock is checked again when the order is placed.
 */
export async function holdStock(cartId: string, lines: LineInput[], clientKey?: string) {
  const settings = await getStoreSettings();
  const expiresAt = new Date(Date.now() + settings.reservationMinutes * 60_000);

  return db.$transaction(async (tx) => {
    await lockCheckout(tx, cartId);
    // Anything released changes what listings show as available, as does anything newly held.
    let changed = (await releaseExpiredHolds(tx)) + (await releaseCartHolds(tx, cartId)) > 0;
    const short: { variantId: string; held: number }[] = [];

    if (clientKey) {
      const others = await tx.stockReservation.findMany({
        where: { clientKey, cartId: { not: cartId }, expiresAt: { gt: new Date() } },
        distinct: ["cartId"],
        select: { cartId: true },
        take: MAX_HELD_CHECKOUTS_PER_CLIENT,
      });
      if (others.length >= MAX_HELD_CHECKOUTS_PER_CLIENT) return { expiresAt: null, short, limited: true, changed };
    }

    for (const l of lines) {
      // Hold the full quantity if free stock allows, otherwise as much as is left. Live pieces only.
      const rows = await tx.$queryRaw<{ held: number }[]>`
        WITH v AS (
          SELECT t.id, LEAST(${l.quantity}::int, t.stock - t.reserved) AS q
          FROM "Variant" t JOIN "Product" p ON p.id = t."productId"
          WHERE t.id = ${l.variantId} AND p.status = 'LIVE'
          FOR UPDATE OF t
        )
        UPDATE "Variant" t SET reserved = t.reserved + v.q FROM v WHERE t.id = v.id AND v.q > 0
        RETURNING v.q AS held`;
      const held = rows[0]?.held ?? 0;
      if (held > 0) {
        changed = true;
        await tx.stockReservation.create({ data: { cartId, clientKey, variantId: l.variantId, quantity: held, expiresAt } });
      }
      if (held < l.quantity) short.push({ variantId: l.variantId, held });
    }
    return { expiresAt, short, limited: false, changed };
  }, TX_OPTIONS);
}

export class CheckoutError extends Error {
  constructor(
    message: string,
    readonly code: "empty" | "unavailable" | "price-changed" | "cod-blocked" | "cod-limit" | "too-many-open" | "discount",
  ) {
    super(message);
  }
}

export type ShopperDetails = {
  name: string;
  phone: string; // E.164
  city: string;
  line1: string;
  line2?: string;
  area?: string;
  note?: string;
  giftWrap: boolean;
  giftNote?: string;
};

/** Marks the payment row that holds an order's advance delivery fee. */
export const ADVANCE_PROVIDER = "advance";

/** A shopper may have at most this many orders waiting for confirmation in a day before we ask them to message us. */
export const MAX_OPEN_ORDERS_PER_PHONE = 3;

/** A repeat submit of the same checkout within this window returns the order already placed. */
const DUPLICATE_WINDOW_MS = 30 * 60_000;

/** Cancellations that say something about the customer (not "Out of stock"), for the risk score. */
const CUSTOMER_CANCELLATIONS = ["Customer cancelled", "Could not reach the customer", "Fake or duplicate order"];

const sameLines = (a: { variantId: string | null; quantity: number }[], b: LineInput[]) =>
  a.length === b.length && b.every((l) => a.some((x) => x.variantId === l.variantId && x.quantity === l.quantity));

/**
 * Places a cash-on-delivery order in one transaction: returns this checkout's holds, takes the stock
 * (refusing if any piece sold out meanwhile), and saves the order with a frozen copy of every name
 * and price. `expectedTotalMinor` is what the shopper saw; if prices changed, nothing is saved.
 * The order gets its risk score here, and an advance delivery fee when the COD rules ask for one.
 */
export async function placeCodOrder(input: { cartId: string; lines: LineInput[]; expectedTotalMinor: number; shopper: ShopperDetails; code?: string | null; accountId?: string | null }) {
  const [settings, cod] = await Promise.all([getStoreSettings(), getCodRules()]);
  if (input.lines.length === 0) throw new CheckoutError("Your bag is empty.", "empty");

  return db.$transaction(async (tx) => {
    await lockCheckout(tx, input.cartId);

    // Double click, back-and-resubmit or two tabs: return the order this checkout already placed.
    const previous = await tx.order.findFirst({
      where: { checkoutKey: input.cartId, createdAt: { gt: new Date(Date.now() - DUPLICATE_WINDOW_MS) } },
      orderBy: { createdAt: "desc" },
      select: { id: true, number: true, items: { select: { variantId: true, quantity: true } } },
    });
    if (previous && sameLines(previous.items, input.lines)) return { id: previous.id, number: previous.number, duplicate: true };

    await releaseExpiredHolds(tx);
    await releaseCartHolds(tx, input.cartId);

    const priced = await priceLines(input.lines, undefined, tx);
    if (priced.length !== input.lines.length) {
      throw new CheckoutError("A piece in your bag is no longer available. Please review your bag.", "unavailable");
    }
    // Discounts are worked out again here, with the code's row locked until this order is saved.
    const offers = await discountsFor(tx, priced, { code: input.code, phone: input.shopper.phone, lockCode: true });
    if (offers.codeError) throw new CheckoutError(offers.codeError, "discount");
    const totals = totalsFor(priced, settings, input.shopper.city, offers.discounts);
    if (input.code && totals.codeProblem) throw new CheckoutError(totals.codeProblem, "discount");
    if (totals.totalMinor !== input.expectedTotalMinor) {
      throw new CheckoutError("The total changed while you were checking out. Please check the new total.", "price-changed");
    }
    if (!codAllowed(totals.totalMinor, cod)) {
      throw new CheckoutError("Orders this size cannot be paid in cash on delivery. Please message us on WhatsApp and we will arrange it with you.", "cod-limit");
    }

    for (const l of priced) {
      const taken = await tx.$executeRaw`
        UPDATE "Variant" SET stock = stock - ${l.quantity}::int WHERE id = ${l.variantId} AND stock - reserved >= ${l.quantity}::int`;
      if (taken !== 1) {
        throw new CheckoutError(`${l.name}${l.variantLabel ? `, ${l.variantLabel.toLowerCase()},` : ""} sold out while you were checking out.`, "unavailable");
      }
    }

    const { shopper } = input;
    const open = await tx.order.count({
      where: { shipPhone: shopper.phone, status: "NEW", createdAt: { gt: new Date(Date.now() - 24 * 60 * 60_000) } },
    });
    if (open >= MAX_OPEN_ORDERS_PER_PHONE) {
      throw new CheckoutError(
        "You already have orders waiting for our confirmation call. Please message us on WhatsApp and we will add this to them.",
        "too-many-open",
      );
    }
    const customer = await tx.customer.upsert({
      where: { phone: shopper.phone },
      update: {},
      create: { phone: shopper.phone, name: shopper.name },
    });
    if (customer.codBlocked) {
      throw new CheckoutError("Cash on delivery is not available for this number. Please message us on WhatsApp to order.", "cod-blocked");
    }
    if (!customer.name) await tx.customer.update({ where: { id: customer.id }, data: { name: shopper.name } });
    if ((await tx.address.count({ where: { customerId: customer.id } })) === 0) {
      await tx.address.create({
        data: {
          customerId: customer.id,
          name: shopper.name,
          phone: shopper.phone,
          line1: shopper.line1,
          line2: shopper.line2,
          area: shopper.area,
          city: shopper.city,
          isDefault: true,
        },
      });
    }

    // Risk from this number's history (plan v2: flagged for staff, never blocked).
    const [cancelled, delivered] = await Promise.all([
      tx.order.count({ where: { customerId: customer.id, status: "CANCELLED", OR: [{ closedReason: { in: CUSTOMER_CANCELLATIONS } }, { closedReason: { startsWith: "Not confirmed within" } }] } }),
      tx.order.count({ where: { customerId: customer.id, status: { in: ["DELIVERED", "CASH_RECEIVED"] } } }),
    ]);
    const risk = scoreOrder({
      refused: customer.refusalCount,
      cancelled,
      delivered,
      openOrders: open,
      line1: shopper.line1,
      area: shopper.area,
      totalMinor: totals.totalMinor,
    });
    const silverSubtotalMinor = priced.filter((l) => l.line === "silver").reduce((sum, l) => sum + l.priceMinor * l.quantity, 0);
    const advance = advanceFor({ score: risk.score, silverSubtotalMinor, totalMinor: totals.totalMinor }, cod);

    const costs = new Map(
      (await tx.variant.findMany({ where: { id: { in: priced.map((l) => l.variantId) } }, select: { id: true, costMinor: true } })).map((v) => [v.id, v.costMinor]),
    );

    const order = await tx.order.create({
      data: {
        customerId: customer.id,
        // The signed-in shopper's account (from the session cookie, never the form).
        accountId: input.accountId ?? null,
        shipName: shopper.name,
        shipPhone: shopper.phone,
        shipLine1: shopper.line1,
        shipLine2: shopper.line2,
        shipArea: shopper.area,
        shipCity: shopper.city,
        checkoutKey: input.cartId,
        subtotalMinor: totals.subtotalMinor,
        discountMinor: totals.discountMinor,
        shippingMinor: totals.shippingMinor,
        totalMinor: totals.totalMinor,
        discountCode: totals.applied?.discount.code ?? null,
        discountName: totals.applied?.discount.name ?? null,
        redemption: totals.applied
          ? { create: { discountId: totals.applied.discount.id, phone: shopper.phone, amountMinor: totals.applied.itemsMinor + totals.applied.shippingOffMinor } }
          : undefined,
        giftWrap: shopper.giftWrap,
        giftNote: shopper.giftWrap ? shopper.giftNote : null,
        customerNote: shopper.note,
        riskScore: risk.score,
        riskReasons: risk.reasons,
        advanceMinor: advance.advanceMinor,
        items: {
          create: priced.map((l) => ({
            productId: l.productId,
            variantId: l.variantId,
            sku: l.sku,
            name: l.name,
            variantLabel: l.variantLabel,
            line: l.line === "silver" ? "SILVER" : "FASHION",
            unitPriceMinor: l.priceMinor,
            unitCostMinor: costs.get(l.variantId) ?? null,
            quantity: l.quantity,
            lineTotalMinor: l.priceMinor * l.quantity,
          })),
        },
        payments: {
          create: [
            { method: "COD" as const, status: "PENDING" as const, amountMinor: totals.totalMinor - advance.advanceMinor },
            // The advance is paid by bank transfer or wallet before dispatch; staff mark it received.
            ...(advance.advanceMinor > 0 ? [{ method: "BANK_TRANSFER" as const, status: "PENDING" as const, amountMinor: advance.advanceMinor, provider: ADVANCE_PROVIDER }] : []),
          ],
        },
        history: {
          create: {
            to: "NEW",
            actor: "customer",
            note: advance.reason ? `Placed online, cash on delivery. Advance asked: ${advance.reason.toLowerCase()}` : "Placed online, cash on delivery",
          },
        },
      },
      select: { id: true, number: true },
    });
    // The WhatsApp confirmation, saved with the order so it is sent even if the send that follows fails.
    await queueMessage(tx, order.id, "CONFIRM");
    return { ...order, duplicate: false };
  }, TX_OPTIONS);
}

// ─── Private order links ─────────────────────────────────────────────────────

function secret() {
  const value = process.env.ORDER_LINK_SECRET;
  if (!value || value.length < 32) throw new Error("ORDER_LINK_SECRET must be set to at least 32 characters");
  return value;
}

/** An unguessable link token for an order's confirmation page: "<orderId>.<signature>". */
export function orderToken(orderId: string) {
  const sig = createHmac("sha256", secret()).update(`order:${orderId}`).digest("base64url");
  return `${orderId}.${sig}`;
}

/** The order id inside a valid token, or null. */
export function verifyOrderToken(token: string) {
  if (token.length > 120 || !/^[\w-]+\.[\w-]+$/.test(token)) return null;
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const orderId = token.slice(0, dot);
  const expected = Buffer.from(orderToken(orderId));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given) ? orderId : null;
}

/** What the shopper sees on their confirmation page. */
export async function getOrderForShopper(orderId: string) {
  return db.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      number: true,
      status: true,
      createdAt: true,
      shipments: { orderBy: { createdAt: "desc" }, take: 1, select: { courier: true, trackingNumber: true, deliveredAt: true } },
      shipName: true,
      shipPhone: true,
      shipLine1: true,
      shipLine2: true,
      shipArea: true,
      shipCity: true,
      subtotalMinor: true,
      shippingMinor: true,
      discountMinor: true,
      discountName: true,
      totalMinor: true,
      giftWrap: true,
      advanceMinor: true,
      payments: { where: { provider: ADVANCE_PROVIDER }, select: { status: true }, take: 1 },
      items: { select: { id: true, name: true, variantLabel: true, quantity: true, unitPriceMinor: true, lineTotalMinor: true } },
    },
  });
}
