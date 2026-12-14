import { daysFor, deliveryFeeFor, zoneFor, type ShopperDelivery } from "./store-settings";

/**
 * The product page's delivery estimate by city (plan v2, Product: "delivery estimate by city"):
 * what delivery costs for this piece to a city, and the working days it usually takes, from the
 * shop's delivery settings. Pure, so it is unit-tested; the date is worked out in the browser.
 *
 * Working days are Monday to Saturday in Pakistan; public holidays are not known here, so the
 * shop says "usually".
 */

const KARACHI = "Asia/Karachi";
const DAY = 86_400_000;

/** The calendar day in Pakistan for a moment, as a UTC-midnight Date (so adding days never crosses a time change). */
function karachiDay(at: Date) {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: KARACHI, year: "numeric", month: "2-digit", day: "2-digit" }).format(at).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** The day `n` working days after `from` (Sundays are skipped). */
export function addWorkingDays(from: Date, n: number) {
  let day = from;
  let left = n;
  while (left > 0) {
    day = new Date(day.getTime() + DAY);
    if (day.getUTCDay() !== 0) left--;
  }
  return day;
}

/** The first and last day an order placed at `now` usually arrives, counting from the next day. */
export function arrivalWindow(now: Date, days: { min: number; max: number }) {
  const today = karachiDay(now);
  return { from: addWorkingDays(today, days.min), to: addWorkingDays(today, days.max) };
}

const dayFormat = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** "Tue 16 Dec", or "Tue 16 – Fri 19 Dec" style ranges. */
export function windowText(w: { from: Date; to: Date }) {
  const from = dayFormat.format(w.from);
  const to = dayFormat.format(w.to);
  return from === to ? from : `${from} – ${to}`;
}

export type Estimate = { feeMinor: number; free: boolean; days: { min: number; max: number }; zoned: boolean };

/** Delivery for one piece of this price to a city: its zone's fee and days, or the standard ones. */
export function estimateFor(city: string, priceMinor: number, delivery: ShopperDelivery): Estimate {
  const feeMinor = deliveryFeeFor(priceMinor, city, delivery);
  return { feeMinor, free: feeMinor === 0, days: daysFor(city, delivery), zoned: zoneFor(city, delivery) !== null };
}
