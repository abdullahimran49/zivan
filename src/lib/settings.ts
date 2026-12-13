import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "./db";
import { parseCod, parseDelivery, parseShop, parseTemplates, type CodRules, type DeliverySettings, type ShopInfo, type Templates } from "./store-settings";

/**
 * Store-wide settings the owner changes at /admin/settings (rules in store-settings.ts; the
 * announcement bar is home page content, see homepage.ts). Call `updateTag(SETTINGS_TAG)` after
 * changing them.
 */
export type StoreSettings = {
  /** The standard delivery fee, for anywhere not in a zone. */
  deliveryFeeMinor: number;
  freeShippingThresholdMinor: number;
  /** Minutes a checkout holds stock before it is released. */
  reservationMinutes: number;
  delivery: DeliverySettings;
  shop: ShopInfo;
};

export const SETTINGS_TAG = "settings";

/** Setting rows this file owns. The three legacy keys are read until `delivery` is first saved. */
export const SETTING_KEYS = { delivery: "delivery", shop: "shop", templates: "whatsappTemplates", cod: "codRules" } as const;
const LEGACY_DELIVERY_KEYS = ["deliveryFeeMinor", "freeShippingThresholdMinor", "reservationMinutes"];

/** Settings with defaults for anything unset or malformed. */
export async function getStoreSettings(): Promise<StoreSettings> {
  "use cache";
  cacheTag(SETTINGS_TAG);
  cacheLife("hours");
  const rows = await db.setting.findMany({ where: { key: { in: [SETTING_KEYS.delivery, SETTING_KEYS.shop, ...LEGACY_DELIVERY_KEYS] } } });
  const value = Object.fromEntries(rows.map((r) => [r.key, r.value])) as Record<string, unknown>;
  const delivery = parseDelivery(value[SETTING_KEYS.delivery], value);
  const shop = parseShop(value[SETTING_KEYS.shop], { whatsapp: process.env.CONTACT_WHATSAPP, email: process.env.CONTACT_EMAIL });
  return {
    deliveryFeeMinor: delivery.standardFeeMinor,
    freeShippingThresholdMinor: delivery.freeOverMinor,
    reservationMinutes: delivery.holdMinutes,
    delivery,
    shop,
  };
}

/** The WhatsApp message templates staff send from the order page. */
export async function getTemplates(): Promise<Templates> {
  "use cache";
  cacheTag(SETTINGS_TAG);
  cacheLife("hours");
  const row = await db.setting.findUnique({ where: { key: SETTING_KEYS.templates } });
  return parseTemplates(row?.value);
}

/** Cash-on-delivery rules: the advance delivery fee and the COD order limit. */
export async function getCodRules(): Promise<CodRules> {
  "use cache";
  cacheTag(SETTINGS_TAG);
  cacheLife("hours");
  const row = await db.setting.findUnique({ where: { key: SETTING_KEYS.cod } });
  return parseCod(row?.value);
}
