import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "./db";

/** Store-wide settings the owner can change in the dashboard (the announcement bar is home page content, see homepage.ts). Defaults follow plan v2 (see the client questions doc). */
export type StoreSettings = {
  deliveryFeeMinor: number;
  freeShippingThresholdMinor: number;
  /** Minutes a checkout holds stock before it is released. */
  reservationMinutes: number;
};

export const SETTINGS_TAG = "settings";

export const defaultSettings: StoreSettings = {
  deliveryFeeMinor: 25_000,
  freeShippingThresholdMinor: 500_000,
  reservationMinutes: 15,
};

const isMoney = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

/** Settings with defaults for anything unset or malformed. Call `updateTag(SETTINGS_TAG)` after changing them. */
export async function getStoreSettings(): Promise<StoreSettings> {
  "use cache";
  cacheTag(SETTINGS_TAG);
  cacheLife("hours");
  const rows = await db.setting.findMany({ where: { key: { in: Object.keys(defaultSettings) } } });
  const value = Object.fromEntries(rows.map((r) => [r.key, r.value])) as Record<string, unknown>;
  return {
    deliveryFeeMinor: isMoney(value.deliveryFeeMinor) ? value.deliveryFeeMinor : defaultSettings.deliveryFeeMinor,
    freeShippingThresholdMinor: isMoney(value.freeShippingThresholdMinor)
      ? value.freeShippingThresholdMinor
      : defaultSettings.freeShippingThresholdMinor,
    reservationMinutes:
      Number.isInteger(value.reservationMinutes) && (value.reservationMinutes as number) > 0
        ? (value.reservationMinutes as number)
        : defaultSettings.reservationMinutes,
  };
}
