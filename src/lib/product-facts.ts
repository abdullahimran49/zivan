import type { Line, ProductFacets } from "./catalog-types";
import { formatPKR } from "./money";
import { daysText, feesSentence, type ShopperDelivery } from "./store-settings";

/**
 * What a product page may say about a piece, from what staff saved for it and the shop's delivery
 * settings. Pure, so it is unit-tested. A claim shoppers rely on (925 silver, nickel-free) is made
 * only when the piece itself says so, never because of the line it is in.
 */

/** Saved details only the product page shows. Null when staff left the box empty. */
export type ProductFacts = { purity: string | null; dimensions: string | null; careNotes: string | null; inTheBox: string | null };

const text = (v: string | null) => v?.trim() || null;

export const productFacts = (row: ProductFacts): ProductFacts => ({
  purity: text(row.purity),
  dimensions: text(row.dimensions),
  careNotes: text(row.careNotes),
  inTheBox: text(row.inTheBox),
});

/** The material promise beside delivery and exchanges, or null when nothing saved supports one. */
export function materialPromise(line: Line, facets: Pick<ProductFacets, "metal" | "nickelFree">, facts: Pick<ProductFacts, "purity">) {
  // The saved purity settles it; the metal's name counts only when no purity was entered.
  if (line === "silver" && /\b925\b/.test(facts.purity ?? facets.metal ?? "")) return { title: "925 sterling silver", text: "92.5% pure silver" };
  if (facets.nickelFree) return { title: "Nickel-free", text: "Made without nickel" };
  return null;
}

/** The piece's own care notes, or general advice for its line. */
export const careText = (line: Line, facts: Pick<ProductFacts, "careNotes">) =>
  facts.careNotes ??
  (line === "silver"
    ? "Store in a closed pouch or box to slow tarnish. Polish with a soft dry cloth. Remove before swimming or showering."
    : "Keep away from perfume, water and lotion. Wipe with a soft dry cloth and store in a closed pouch or box.");

/** Delivery times and fees in words, from the live settings: zones included. */
export function deliverySentence(delivery: ShopperDelivery) {
  const all = [delivery.standardDays, ...delivery.zones.map((z) => z.days)];
  const range = { min: Math.min(...all.map((d) => d.min)), max: Math.max(...all.map((d) => d.max)) };
  const varies = all.some((d) => d.min !== range.min || d.max !== range.max);
  const time = `Delivered in ${daysText(range)} working ${range.max === 1 ? "day" : "days"} across Pakistan${varies ? ", depending on your city" : ""}.`;
  if (delivery.freeOverMinor === 0) return `${time} Delivery is free.`;
  return `${time} Delivery costs ${feesSentence(delivery)}. Orders of ${formatPKR(delivery.freeOverMinor)} or more are delivered free.`;
}
