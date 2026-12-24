"use server";

import { revalidateTag, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { getAccount } from "@/lib/account/session";
import { recordOrderPlaced } from "@/lib/analytics/record";
import { CATALOG_TAG, getBagExtras, type BagExtra } from "@/lib/catalog";
import { clientKey, hashedKey } from "@/lib/client-key";
import { forgetCheckout, markCheckoutConverted, rememberCheckout } from "@/lib/abandoned-cart";
import { takeLimits } from "@/lib/rate-limit";
import { db } from "@/lib/db";
import { discountsFor } from "@/lib/discount-offers";
import { DISCOUNT_LIMITS, type ShopperDiscount } from "@/lib/discounts";
import { CheckoutError, cleanLines, holdStock, orderToken, placeCodOrder, priceLines, totalsFor, type PricedLine } from "@/lib/orders";
import { CITY_NOT_LISTED, isListedCity, normaliseCity, normalisePkMobile } from "@/lib/pakistan";
import { getStoreSettings } from "@/lib/settings";
import { shopperDelivery, type ShopperDelivery } from "@/lib/store-settings";
import { deliverSoon } from "@/lib/whatsapp/messages";

export type BagQuote = {
  lines: PricedLine[];
  subtotalMinor: number;
  shippingMinor: number;
  totalMinor: number;
  freeShippingThresholdMinor: number;
  /** Fees and times by city, so checkout shows the right fee as the city is typed (the server works it out again). */
  delivery: ShopperDelivery;
  /** Automatic sales that are on now, with the pieces of this bag each covers. Never holds a code. */
  discounts: ShopperDiscount[];
  discountMinor: number;
  /** The automatic sale the bag gets now, if any. */
  discountName: string | null;
};

const isCartId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

async function quote(lines: PricedLine[]): Promise<BagQuote> {
  const settings = await getStoreSettings();
  const { discounts } = lines.length ? await discountsFor(db, lines) : { discounts: [] };
  const t = totalsFor(lines, settings, null, discounts);
  return {
    lines,
    subtotalMinor: t.subtotalMinor,
    discountMinor: t.discountMinor,
    discountName: t.applied?.discount.name ?? null,
    shippingMinor: t.shippingMinor,
    totalMinor: t.totalMinor,
    freeShippingThresholdMinor: settings.freeShippingThresholdMinor,
    delivery: shopperDelivery(settings.delivery),
    discounts,
  };
}

// Guessing codes is slow: a few tries a minute per address, and per checkout.
const CODE_TRIES = { limit: 8, windowMs: 60_000 };

/**
 * Orders placed (each one holds stock and sends a WhatsApp message). Generous per address, since
 * Pakistani mobile networks put many phones behind one; tighter per mobile number, since nobody
 * places more than a few real cash-on-delivery orders a day.
 */
const ORDER_LIMITS = {
  perClient: { limit: 30, windowMs: 60 * 60_000 },
  perPhone: { limit: 5, windowMs: 24 * 60 * 60_000 },
};

export type CodeResult = { discount: ShopperDiscount; error?: undefined } | { discount?: undefined; error: string };

/**
 * Checks a discount code for this bag. The mobile number, once typed, settles first-order and
 * once-per-customer codes; everything is checked again when the order is placed.
 */
export async function applyCode(cartId: unknown, rawLines: unknown, rawCode: unknown, rawPhone: unknown): Promise<CodeResult> {
  const code = typeof rawCode === "string" ? rawCode.slice(0, DISCOUNT_LIMITS.code + 10) : "";
  if (!code.trim()) return { error: "Enter a code." };
  if (!isCartId(cartId)) return { error: "Your checkout expired. Please refresh the page." };
  const key = await clientKey();
  const allowed = key
    ? await takeLimits(["code:client", key, CODE_TRIES], ["code:cart", cartId, CODE_TRIES])
    : await takeLimits(["code:cart", cartId, CODE_TRIES]);
  if (!allowed) {
    return { error: "Too many tries. Wait a minute, then try again." };
  }
  const lines = await priceLines(cleanLines(rawLines), cartId);
  if (lines.length === 0) return { error: "Your bag is empty." };
  const phone = typeof rawPhone === "string" ? normalisePkMobile(rawPhone.slice(0, 20)) : null;
  const found = await discountsFor(db, lines, { code, phone });
  if (found.codeError) return { error: found.codeError };
  const discount = found.discounts.find((d) => d.code === found.code);
  return discount ? { discount } : { error: "We do not recognise that code. Check it and try again." };
}

/** Fresh prices and stock for the bag page. */
export async function refreshBag(rawLines: unknown, cartId?: unknown): Promise<BagQuote> {
  return quote(await priceLines(cleanLines(rawLines), isCartId(cartId) ? cartId : undefined));
}

/**
 * "Add to your order" for the bag page. The distance to free delivery comes from the page's own
 * quote: it only changes which extras come first, so a wrong value costs nothing.
 */
export async function bagExtras(rawLines: unknown, rawToFreeMinor: unknown): Promise<BagExtra[]> {
  const lines = cleanLines(rawLines);
  if (lines.length === 0) return [];
  const toFree = typeof rawToFreeMinor === "number" && Number.isInteger(rawToFreeMinor) ? Math.min(Math.max(rawToFreeMinor, 0), 100_000_000) : 0;
  return getBagExtras(lines.map((l) => l.variantId), toFree);
}

const REMINDER_SAVES = { limit: 30, windowMs: 10 * 60_000 };

/**
 * The checkout's "Remind me on WhatsApp if I don't finish" box. Ticked with a valid mobile, the
 * checkout is saved for one reminder (src/lib/abandoned-cart.ts); unticked, it is forgotten. Saves
 * nothing else the shopper typed but their first name.
 */
export async function setCheckoutReminder(cartId: unknown, wanted: unknown, rawPhone: unknown, rawName: unknown, rawLines: unknown): Promise<{ saved: boolean }> {
  if (!isCartId(cartId)) return { saved: false };
  if (wanted !== true) {
    await forgetCheckout(cartId);
    return { saved: false };
  }
  const phone = typeof rawPhone === "string" ? normalisePkMobile(rawPhone.slice(0, 20)) : null;
  if (!phone) return { saved: false };
  const key = await clientKey();
  if (!(await takeLimits(...(key ? [["reminder:client", key, REMINDER_SAVES] as [string, string, typeof REMINDER_SAVES]] : []), ["reminder:cart", cartId, REMINDER_SAVES]))) return { saved: false };
  await rememberCheckout({ cartId, phone, name: typeof rawName === "string" ? rawName.slice(0, 80) : "", lines: rawLines });
  return { saved: true };
}

/** Holds stock for this checkout and returns the quote the shopper will pay. */
export async function startCheckout(cartId: unknown, rawLines: unknown): Promise<BagQuote & { expiresAt: string | null; short: string[] }> {
  const lines = cleanLines(rawLines);
  if (!isCartId(cartId) || lines.length === 0) return { ...(await quote([])), expiresAt: null, short: [] };
  const hold = await holdStock(cartId, lines, await clientKey());
  // Held stock changes what listings show as available: mark the catalog stale (refreshed in the background).
  if (hold.changed) revalidateTag(CATALOG_TAG, "max");
  const priced = await priceLines(lines, cartId);
  // Without a hold (visitor limit reached) nothing is short yet: stock is checked again when the order is placed.
  const short = hold.limited ? priced.filter((l) => l.available < l.quantity).map((l) => l.variantId) : hold.short.map((s) => s.variantId);
  return { ...(await quote(priced)), expiresAt: hold.expiresAt?.toISOString() ?? null, short };
}

export type CheckoutState = {
  error?: string;
  fields?: Partial<Record<"name" | "phone" | "city" | "line1" | "giftNote", string>>;
  /** Echo of what was typed, so a failed submit keeps the form filled. */
  values?: Record<string, string>;
  /** Set when the bag changed on the server (sold out or new price) and must be reviewed. */
  bagChanged?: boolean;
  /** Set when the discount code could not be used: shown by the code field. */
  codeError?: boolean;
};

const text = (form: FormData, key: string, max: number) => String(form.get(key) ?? "").trim().replace(/\s+/g, " ").slice(0, max);

/** Places a cash-on-delivery order, then sends the shopper to their private confirmation page. */
export async function placeOrder(_prev: CheckoutState, form: FormData): Promise<CheckoutState> {
  const values = {
    name: text(form, "name", 80),
    phone: text(form, "phone", 20),
    city: text(form, "city", 60),
    line1: text(form, "line1", 160),
    area: text(form, "area", 80),
    note: text(form, "note", 300),
    giftNote: text(form, "giftNote", 200),
  };
  const giftWrap = form.get("giftWrap") === "on";

  // Bots fill every field; people never see this one.
  if (text(form, "website", 100)) return { error: "Something went wrong. Please try again.", values };

  const fields: CheckoutState["fields"] = {};
  if (values.name.length < 2) fields.name = "Enter the name for delivery.";
  const phone = normalisePkMobile(values.phone);
  if (!phone) fields.phone = "Enter a Pakistani mobile number, like 0300 1234567.";
  if (values.city.length < 2) fields.city = "Enter your city or town.";
  else if (!isListedCity(values.city)) fields.city = CITY_NOT_LISTED;
  if (values.line1.length < 5) fields.line1 = "Enter your house number and street.";
  if (Object.keys(fields).length > 0) return { error: "Please check the highlighted fields.", fields, values };

  const client = await clientKey();
  const phoneKey = hashedKey("phone", phone!);
  const checks: [string, string, typeof ORDER_LIMITS.perClient][] = [];
  if (client) checks.push(["order:client", client, ORDER_LIMITS.perClient]);
  if (phoneKey) checks.push(["order:phone", phoneKey, ORDER_LIMITS.perPhone]);
  if (!(await takeLimits(...checks))) {
    return { error: "Too many orders from here today. Please message us on WhatsApp and we will help.", values };
  }

  let lines: unknown;
  try {
    lines = JSON.parse(String(form.get("lines") ?? "[]"));
  } catch {
    lines = [];
  }
  const cartId = form.get("cartId");
  const expectedTotalMinor = Number(form.get("expectedTotalMinor"));
  if (!isCartId(cartId) || !Number.isInteger(expectedTotalMinor)) return { error: "Your checkout expired. Please refresh the page.", values };

  const account = await getAccount();
  let token: string;
  try {
    const order = await placeCodOrder({
      cartId,
      accountId: account?.id ?? null,
      lines: cleanLines(lines),
      expectedTotalMinor,
      code: text(form, "code", DISCOUNT_LIMITS.code + 10) || null,
      shopper: {
        name: values.name,
        phone: phone!,
        city: normaliseCity(values.city),
        line1: values.line1,
        area: values.area || undefined,
        note: values.note || undefined,
        giftWrap,
        giftNote: values.giftNote || undefined,
      },
    });
    token = orderToken(order.id);
    // Best effort: the reminder job also checks for an order before it sends anything.
    await markCheckoutConverted(cartId).catch((error) => console.error("markCheckoutConverted failed", error));
    await recordOrderPlaced(order.id);
    // The WhatsApp confirmation goes out once the shopper is on their order page (tried again within seconds, then by the cron job).
    if (!order.duplicate) after(() => deliverSoon(order.id, "CONFIRM"));
  } catch (error) {
    if (error instanceof CheckoutError) {
      return { error: error.message, values, bagChanged: error.code === "unavailable" || error.code === "price-changed", codeError: error.code === "discount" };
    }
    console.error("placeOrder failed", error);
    return { error: "We could not place your order. Nothing was charged. Please try again in a moment.", values };
  }

  // Stock changed: listings and product pages must show it straight away.
  updateTag(CATALOG_TAG);
  redirect(`/order/${token}?placed=1`);
}
