/**
 * Catalog types and fixed taxonomy shared by server and client code. No database access here:
 * queries live in `catalog.ts` (server only).
 */
import { rupees } from "./money";
import type { OptionName } from "./options";

export type Line = "silver" | "fashion";

export type JewelShape = "ring" | "earring" | "necklace" | "bracelet" | "anklet" | "set";

export type Badge = "New" | "Bestseller" | "Low stock";

/** What the storefront needs to show a product. Prices are integer paisa, weights integer milligrams. */
export type CatalogPhoto = { key: string; alt: string; worn: boolean; width: number; height: number };

export type CatalogProduct = {
  id: string;
  slug: string;
  name: string;
  line: Line;
  /** Category slug, e.g. "rings". */
  category: string;
  material: string;
  /** What the piece costs; the cheapest option that can be bought when `priceFrom` is set. */
  priceMinor: number;
  compareAtMinor?: number;
  /** Set when options cost different amounts: the price shown is where they start ("From Rs …"). */
  priceFrom?: true;
  badge?: Badge;
  shape: JewelShape;
  /** Units available to buy now (stock minus checkout holds), across all variants. 0 means sold out. */
  stock: number;
  /** Purchasable variants in display order. A piece with one size has one variant with no label. */
  variants: { id: string; sku: string; label: string | null; stock: number; priceMinor?: number }[];
  /** What a shopper chooses between, when the piece comes in more than one (src/lib/options.ts). `id` is the variant's. */
  sizes?: { id: string; label: string; full: string; stock: number; priceMinor: number }[];
  /** What that choice is called: "Ring size", "Colour"… */
  optionName?: OptionName;
  /** Silver weight in milligrams, shown on Silver pieces. */
  weightMg?: number;
  description: string;
  /** Search page title and description set in the editor; the name and a generated line otherwise. */
  seoTitle?: string;
  seoDescription?: string;
  /** Uploaded photos in display order (keys for src/lib/media/url.ts). Empty: placeholder art is shown. */
  photos?: CatalogPhoto[];
  /** An optional short video (src/lib/media/videos.ts): the file and its poster frame share the key. */
  video?: { key: string; alt: string; width: number; height: number };
  rating?: number;
  reviewCount?: number;
  /** Publish time in ms since epoch. Higher is newer; used by the "Newest" sort. */
  newness: number;
  /** Structured fields the listing filters on (src/lib/listing-filters.ts). Sizes come from `variants`. */
  facets: ProductFacets;
};

export type ProductFacets = { metal: string | null; plating: string | null; stone: string | null; nickelFree: boolean; colours: string[] };

export type CatalogCategory = { name: string; slug: string; description: string; shape: JewelShape };

export type CatalogReview = {
  id: string;
  rating: number;
  title?: string;
  body: string;
  /** Photo keys (render with photoUrl/photoSrcSet). */
  photos: string[];
  /** The shop's public answer. */
  reply?: string;
  /** ISO date the review was written. */
  date: string;
  /** Public form of the reviewer's name, e.g. "Ayesha K." Never the full name. */
  author: string;
  city?: string;
  /** True only when the review is linked to an order for this piece. */
  verified: boolean;
};

/** "Ayesha Khan" -> "Ayesha K."; "ayesha" -> "Ayesha"; empty -> "A ZIVAN customer". Shown publicly on reviews. */
export function publicName(name: string | null | undefined) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "A ZIVAN customer";
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
  const first = cap(parts[0]);
  return parts.length > 1 ? `${first} ${parts[parts.length - 1].charAt(0).toUpperCase()}.` : first;
}

export const lines: Record<Line, { name: string; short: string; href: string; tagline: string }> = {
  silver: {
    name: "Silver Jewelry",
    short: "Silver",
    href: "/silver",
    tagline: "925 sterling silver, made to last a lifetime",
  },
  fashion: {
    name: "Fashion Jewelry",
    short: "Fashion",
    href: "/fashion",
    tagline: "Gold-plated pieces for every outfit and occasion",
  },
};

export const isLine = (value: string): value is Line => value === "silver" || value === "fashion";

/** Navigation taxonomy: the six categories each line is organised by (plan v2). */
export const categories: { name: string; slug: string; shape: JewelShape }[] = [
  { name: "Rings", slug: "rings", shape: "ring" },
  { name: "Necklaces", slug: "necklaces", shape: "necklace" },
  { name: "Earrings", slug: "earrings", shape: "earring" },
  { name: "Bracelets", slug: "bracelets", shape: "bracelet" },
  { name: "Anklets", slug: "anklets", shape: "anklet" },
  { name: "Sets", slug: "sets", shape: "set" },
];

/** Placeholder art for a category until real photos arrive. Unknown categories fall back to a ring. */
export const shapeFor = (categorySlug: string): JewelShape =>
  categories.find((c) => c.slug === categorySlug)?.shape ?? "ring";

export const priceBands = [
  { label: "Under Rs 3,000", maxMinor: rupees(3000) },
  { label: "Under Rs 5,000", maxMinor: rupees(5000) },
  { label: "Under Rs 10,000", maxMinor: rupees(10000) },
  { label: "Luxury gifts", maxMinor: undefined },
];

export const productHref = (p: Pick<CatalogProduct, "line" | "category" | "slug">) => `/${p.line}/${p.category}/${p.slug}`;

/** Pieces at or below this many units show "Low stock" (client question S9). */
export const LOW_STOCK = 3;

/** Stars and reviews stay hidden until a piece has this many approved reviews (client question D11). */
export const MIN_REVIEWS_TO_SHOW = 3;

/** New and Bestseller come from the merchandised collections; Low stock from what is left to buy. */
export function badgeFor({ isNew, isBestseller, stock }: { isNew: boolean; isBestseller: boolean; stock: number }): Badge | undefined {
  if (stock <= 0) return undefined; // the card shows "Sold out" instead
  if (isNew) return "New";
  if (isBestseller) return "Bestseller";
  if (stock <= LOW_STOCK) return "Low stock";
  return undefined;
}

/** Other pieces from the same line: same category first, then the rest, never the product itself. */
export function relatedFrom<T extends Pick<CatalogProduct, "slug" | "line" | "category">>(product: T, pool: T[], count = 4) {
  const others = pool.filter((p) => p.line === product.line && p.slug !== product.slug);
  return [...others.filter((p) => p.category === product.category), ...others.filter((p) => p.category !== product.category)].slice(0, count);
}

/** Rating shown to shoppers: average to one decimal and count, or nothing below the review threshold. */
export function visibleRating(average: number | null | undefined, count: number) {
  if (count < MIN_REVIEWS_TO_SHOW || average == null) return { rating: undefined, reviewCount: undefined };
  return { rating: Math.round(average * 10) / 10, reviewCount: count };
}

/** Average star rating to one decimal place, or nothing when there are no approved reviews. */
export function averageRating(ratings: number[]) {
  if (ratings.length === 0) return undefined;
  return Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10;
}

/**
 * One readable material line from the structured fields the uploader fills in, e.g.
 * { metal: "Brass", plating: "18k gold", nickelFree: true } becomes "18k gold-plated brass, nickel-free".
 */
export function materialLine(m: { metal?: string | null; plating?: string | null; stone?: string | null; nickelFree?: boolean }) {
  const base = m.metal ? (m.plating ? `${m.plating}-plated ${m.metal.toLowerCase()}` : m.metal) : m.plating ? `${m.plating}-plated` : "";
  const parts = [base, m.stone?.toLowerCase(), m.nickelFree ? "nickel-free" : undefined].filter(Boolean) as string[];
  const text = parts.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
