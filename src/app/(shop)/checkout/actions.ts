"use server";

import { createHmac } from "node:crypto";
import { revalidateTag, updateTag } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { CATALOG_TAG } from "@/lib/catalog";
import { CheckoutError, cleanLines, holdStock, orderToken, placeCodOrder, priceLines, totalsFor, type PricedLine } from "@/lib/orders";
import { normaliseCity, normalisePkMobile } from "@/lib/pakistan";
import { getStoreSettings } from "@/lib/settings";

export type BagQuote = {
  lines: PricedLine[];
  subtotalMinor: number;
  shippingMinor: number;
  totalMinor: number;
  freeShippingThresholdMinor: number;
};

const isCartId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

/**
 * A keyed hash of the visitor's IP address, used only to stop one visitor holding stock for many
 * checkouts. The address itself is never stored. On Vercel the first x-forwarded-for entry is the client.
 */
async function clientKey() {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim();
  if (!ip || !process.env.ORDER_LINK_SECRET) return undefined;
  return createHmac("sha256", process.env.ORDER_LINK_SECRET).update(`client:${ip}`).digest("base64url").slice(0, 32);
}

async function quote(lines: PricedLine[]): Promise<BagQuote> {
  const settings = await getStoreSettings();
  return { lines, ...totalsFor(lines, settings), freeShippingThresholdMinor: settings.freeShippingThresholdMinor };
}

/** Fresh prices and stock for the bag page. */
export async function refreshBag(rawLines: unknown, cartId?: unknown): Promise<BagQuote> {
  return quote(await priceLines(cleanLines(rawLines), isCartId(cartId) ? cartId : undefined));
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
  if (values.line1.length < 5) fields.line1 = "Enter your house number and street.";
  if (Object.keys(fields).length > 0) return { error: "Please check the highlighted fields.", fields, values };

  let lines: unknown;
  try {
    lines = JSON.parse(String(form.get("lines") ?? "[]"));
  } catch {
    lines = [];
  }
  const cartId = form.get("cartId");
  const expectedTotalMinor = Number(form.get("expectedTotalMinor"));
  if (!isCartId(cartId) || !Number.isInteger(expectedTotalMinor)) return { error: "Your checkout expired. Please refresh the page.", values };

  let token: string;
  try {
    const order = await placeCodOrder({
      cartId,
      lines: cleanLines(lines),
      expectedTotalMinor,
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
  } catch (error) {
    if (error instanceof CheckoutError) {
      return { error: error.message, values, bagChanged: error.code === "unavailable" || error.code === "price-changed" };
    }
    console.error("placeOrder failed", error);
    return { error: "We could not place your order. Nothing was charged. Please try again in a moment.", values };
  }

  // Stock changed: listings and product pages must show it straight away.
  updateTag(CATALOG_TAG);
  redirect(`/order/${token}`);
}
