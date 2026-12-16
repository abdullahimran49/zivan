import type { CollectionRule } from "./collections";

/**
 * The header menu's Collections and Shop by price columns. Pure, so the split is tested on its own.
 *
 * A featured collection that is only a price limit ("Under Rs 2,000": pieces under a price, maybe of
 * one line, maybe in stock only) is a price, not a collection: it shows under Shop by price, in price
 * order with the fixed bands, and replaces a fixed band of the same amount. Every other featured
 * collection stays under Collections, in the order staff set.
 */

/** Price bands the listings filter by (`?price=` in rupees, read by ListingView). Their addresses must not change. */
export const MENU_PRICES = [3000, 5000, 10000] as const;

export type MenuCollection = { name: string; slug: string; /** Set for a price-only collection: its upper price, in paisa. */ priceMinor?: number };
export type MenuLink = { label: string; href: string };

/** The upper price of a rule that only limits price (and perhaps line and stock), or null. */
export function priceBandOf(rule: CollectionRule | null): number | null {
  if (!rule || rule.maxPriceMinor == null || rule.categorySlug || rule.minPriceMinor != null) return null;
  return rule.maxPriceMinor;
}

const rupeesText = (minor: number) => `Under Rs ${(minor / 100).toLocaleString("en-PK")}`;

export function menuColumns(lineHref: string, collections: readonly MenuCollection[]): { collections: MenuLink[]; prices: MenuLink[] } {
  const bands = collections.filter((c): c is MenuCollection & { priceMinor: number } => c.priceMinor != null);
  const taken = new Set(bands.map((b) => b.priceMinor));
  const prices = [
    ...bands.map((b) => ({ minor: b.priceMinor, link: { label: b.name, href: `/collections/${b.slug}` } })),
    ...MENU_PRICES.filter((r) => !taken.has(r * 100)).map((r) => ({ minor: r * 100, link: { label: rupeesText(r * 100), href: `${lineHref}?price=${r}` } })),
  ]
    .sort((a, b) => a.minor - b.minor)
    .map((p) => p.link);
  return {
    collections: collections.filter((c) => c.priceMinor == null).map((c) => ({ label: c.name, href: `/collections/${c.slug}` })),
    prices: [...prices, { label: "All prices", href: lineHref }],
  };
}
