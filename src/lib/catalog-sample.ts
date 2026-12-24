/**
 * Demo catalog that `prisma/seed.ts` loads into development, CI and preview databases.
 * The storefront never reads this file: it reads the database through `catalog.ts`.
 * Replace with the client's real products before launch. Prices are integer paisa, weights integer milligrams.
 */
import type { JewelShape, Line } from "./catalog-types";
import { rupees } from "./money";

export type SampleProduct = {
  slug: string;
  name: string;
  line: Line;
  category: string;
  material: string;
  priceMinor: number;
  compareAtMinor?: number;
  badge?: "New" | "Bestseller" | "Low stock";
  shape: JewelShape;
  /** Units available across all sizes. 0 means sold out. */
  stock: number;
  /** Ring sizes with their stock. Only for sized pieces. */
  sizes?: { label: string; stock: number }[];
  /** Silver weight in milligrams, shown on Silver pieces. */
  weightMg?: number;
  description: string;
  dimensions?: string;
  careNotes?: string;
  rating?: number;
  reviewCount?: number;
  /** Lower is newer. Used by the "Newest" sort. */
  age: number;
};

/** One-line intro shown under each category title. */
export const categoryDescriptions: Record<string, string> = {
  rings: "Bands, solitaires and stacks, in sizes 6 to 10.",
  necklaces: "Pendants and chains, each with an extender for the perfect length.",
  earrings: "Studs, hoops and drops for every day and every occasion.",
  bracelets: "Cuffs and chains that sit well alone or stacked.",
  anklets: "Fine chains and ghungroo, made for summer and mehndi.",
  sets: "Matching pieces, boxed and ready to give.",
};

/** Structured material fields behind each sample material line (see `materialLine`). */
export const materials: Record<string, { metal: string; purity?: string; plating?: string; stone?: string; nickelFree?: boolean }> = {
  "925 Sterling Silver": { metal: "925 Sterling Silver", purity: "925" },
  "Rhodium-plated 925 sterling silver": { metal: "925 Sterling Silver", purity: "925", plating: "Rhodium" },
  "925 Sterling Silver, zircon": { metal: "925 Sterling Silver", purity: "925", stone: "Zircon" },
  "18k gold-plated brass, nickel-free": { metal: "Brass", plating: "18k gold", nickelFree: true },
  "18k gold-plated brass": { metal: "Brass", plating: "18k gold" },
  "Gold-plated stainless steel": { metal: "Stainless steel", plating: "Gold" },
  "Oxidised alloy, nickel-free": { metal: "Oxidised alloy", nickelFree: true },
  "Gold-plated alloy, kundan stones": { metal: "Alloy", plating: "Gold", stone: "Kundan stones" },
  "Gold-plated brass, shell pearl": { metal: "Brass", plating: "Gold", stone: "Shell pearl" },
};

const ringSizes = (soldOut: string[] = []) =>
  ["6", "7", "8", "9", "10"].map((label) => ({ label, stock: soldOut.includes(label) ? 0 : 3 }));

export const products: SampleProduct[] = [
  {
    slug: "halo-band-ring", name: "Halo Band Ring", line: "silver", category: "rings", material: "925 Sterling Silver",
    priceMinor: rupees(4950), badge: "New", shape: "ring", stock: 12, sizes: ringSizes(["10"]), weightMg: 3200, age: 1,
    rating: 4.8, reviewCount: 23,
    description: "A slim, softly domed band with a high polish. Made to be stacked or worn alone, every day.",
  },
  {
    slug: "noor-drop-earrings", name: "Noor Drop Earrings", line: "silver", category: "earrings", material: "Rhodium-plated 925 sterling silver",
    priceMinor: rupees(6450), badge: "Bestseller", shape: "earring", stock: 20, weightMg: 4100, age: 6, rating: 4.9, reviewCount: 58,
    description: "Teardrop earrings that catch the light as you move. Rhodium plated to keep their shine.",
  },
  {
    slug: "seher-pendant", name: "Seher Pendant Necklace", line: "silver", category: "necklaces", material: "925 Sterling Silver, zircon",
    priceMinor: rupees(8950), shape: "necklace", stock: 9, weightMg: 5600, age: 4, rating: 4.7, reviewCount: 17,
    description: "A single zircon drop on a fine 45 cm chain with a 5 cm extender. Our most gifted piece.",
  },
  {
    slug: "rawan-cuff", name: "Rawan Cuff", line: "silver", category: "bracelets", material: "925 Sterling Silver",
    priceMinor: rupees(11500), badge: "Low stock", shape: "bracelet", stock: 2, weightMg: 14800, age: 8, rating: 5, reviewCount: 6,
    description: "An open cuff with a brushed finish. Gently adjustable to fit most wrists.",
  },
  {
    slug: "ayla-solitaire-ring", name: "Ayla Solitaire Ring", line: "silver", category: "rings", material: "925 Sterling Silver, zircon",
    priceMinor: rupees(7450), shape: "ring", stock: 9, sizes: ringSizes(["6", "9"]), weightMg: 2900, age: 3, rating: 4.6, reviewCount: 12,
    description: "A round zircon in a four-claw setting on a fine band. Classic, quiet, and made to be noticed.",
  },
  {
    slug: "saba-chain-bracelet", name: "Saba Chain Bracelet", line: "silver", category: "bracelets", material: "925 Sterling Silver",
    priceMinor: rupees(5950), shape: "bracelet", stock: 14, weightMg: 6200, age: 9,
    description: "A fine curb chain with a lobster clasp. Length 17 cm with a 2 cm extender.",
  },
  {
    slug: "mahi-anklet", name: "Mahi Anklet", line: "silver", category: "anklets", material: "925 Sterling Silver",
    priceMinor: rupees(4450), shape: "anklet", stock: 0, weightMg: 5100, age: 10, rating: 4.5, reviewCount: 9,
    description: "A delicate anklet with five small silver drops. Length 24 cm with a 3 cm extender.",
  },
  {
    slug: "noor-bridal-set", name: "Noor Bridal Set", line: "silver", category: "sets", material: "925 Sterling Silver, zircon",
    priceMinor: rupees(24500), badge: "New", shape: "set", stock: 3, weightMg: 28400, age: 2,
    description: "Necklace, earrings and ring from the Noor collection, presented in a ZIVAN keepsake box.",
  },
  {
    dimensions: "Hoop 30 mm across", careNotes: "Take off before you sleep. Wipe with a soft dry cloth after wearing.",
    slug: "zara-hoops", name: "Zara Hoops", line: "fashion", category: "earrings", material: "18k gold-plated brass, nickel-free",
    priceMinor: rupees(1850), badge: "New", shape: "earring", stock: 80, age: 1, rating: 4.7, reviewCount: 41,
    description: "Chunky everyday hoops, light enough to wear from morning to night.",
  },
  {
    slug: "mehr-layered-chain", name: "Mehr Layered Chain", line: "fashion", category: "necklaces", material: "18k gold-plated brass",
    priceMinor: rupees(2450), compareAtMinor: rupees(2950), shape: "necklace", stock: 18, age: 5, rating: 4.6, reviewCount: 27,
    description: "Two fine chains joined at one clasp, so the layered look takes a second to put on.",
  },
  {
    slug: "laila-stack-rings", name: "Laila Stack Rings, set of 3", line: "fashion", category: "rings", material: "Gold-plated stainless steel",
    priceMinor: rupees(1650), badge: "Bestseller", shape: "ring", stock: 12, sizes: ringSizes(["6"]), age: 7, rating: 4.8, reviewCount: 64,
    description: "Three slim rings in plain, twisted and beaded finishes. Water resistant and tarnish resistant.",
  },
  {
    slug: "ghungroo-anklet", name: "Ghungroo Anklet", line: "fashion", category: "anklets", material: "Oxidised alloy, nickel-free",
    priceMinor: rupees(1250), shape: "anklet", stock: 80, age: 11, rating: 4.4, reviewCount: 19,
    description: "Traditional ghungroo bells on an oxidised chain. Made for mehndi nights.",
  },
  {
    slug: "inaya-kundan-set", name: "Inaya Kundan Set", line: "fashion", category: "sets", material: "Gold-plated alloy, kundan stones",
    priceMinor: rupees(4950), compareAtMinor: rupees(5950), badge: "New", shape: "set", stock: 6, age: 2,
    description: "A kundan choker with matching jhumkas. Ready for Eid, weddings and every dholki in between.",
  },
  {
    slug: "sana-cuff", name: "Sana Cuff", line: "fashion", category: "bracelets", material: "18k gold-plated brass",
    priceMinor: rupees(1450), shape: "bracelet", stock: 15, age: 8,
    description: "A hammered open cuff that pairs well with watches and stacks.",
  },
  {
    slug: "mira-pearl-drops", name: "Mira Pearl Drops", line: "fashion", category: "earrings", material: "Gold-plated brass, shell pearl",
    priceMinor: rupees(1350), shape: "earring", stock: 2, age: 4, rating: 4.9, reviewCount: 11,
    description: "Shell pearls on fine gold-tone hooks. Light enough to forget you are wearing them.",
  },
  {
    slug: "rida-charm-necklace", name: "Rida Charm Necklace", line: "fashion", category: "necklaces", material: "18k gold-plated brass",
    priceMinor: rupees(1950), shape: "necklace", stock: 11, age: 6,
    description: "A fine chain with a small engraved coin charm. Easy to layer with the Mehr chain.",
  },
];

/** Manual collections behind the home page rows, in display order. */
export const newInSlugs = products
  .filter((p) => p.badge === "New")
  .sort((a, b) => a.age - b.age)
  .map((p) => p.slug);
export const bestsellerSlugs = ["noor-drop-earrings", "laila-stack-rings", "rawan-cuff", "mehr-layered-chain"];

/** Demo gift edits for occasions and recipients (slugs match src/lib/gifts.ts). */
export const giftCollections = [
  { slug: "eid", name: "Eid", slugs: ["inaya-kundan-set", "noor-drop-earrings", "mehr-layered-chain", "zara-hoops", "mira-pearl-drops", "rida-charm-necklace"] },
  { slug: "wedding", name: "Wedding", slugs: ["noor-bridal-set", "inaya-kundan-set", "noor-drop-earrings", "ayla-solitaire-ring"] },
  { slug: "birthday", name: "Birthday", slugs: ["seher-pendant", "laila-stack-rings", "saba-chain-bracelet", "zara-hoops", "mahi-anklet", "rida-charm-necklace"] },
  { slug: "anniversary", name: "Anniversary", slugs: ["ayla-solitaire-ring", "seher-pendant", "halo-band-ring", "rawan-cuff"] },
  { slug: "for-her", name: "For her", slugs: ["seher-pendant", "noor-drop-earrings", "mahi-anklet", "mira-pearl-drops", "laila-stack-rings", "saba-chain-bracelet"] },
  { slug: "for-him", name: "For him", slugs: ["rawan-cuff", "halo-band-ring"] },
  { slug: "for-mum", name: "For mum", slugs: ["noor-drop-earrings", "seher-pendant", "sana-cuff", "inaya-kundan-set"] },
];

/**
 * Demo collections featured in each line's menu: hand-picked (slugs) or by rule. Staff replace these
 * from the dashboard. Rules use the stored shape in src/lib/collections.ts (prices in paisa).
 */
export const menuCollections: {
  slug: string;
  name: string;
  description: string;
  line: "SILVER" | "FASHION";
  slugs?: string[];
  rule?: { line?: "SILVER" | "FASHION"; categorySlug?: string; minPriceMinor?: number; maxPriceMinor?: number; inStockOnly?: boolean };
}[] = [
  { slug: "bridal-silver", name: "Bridal Silver", line: "SILVER", description: "Sterling silver for the wedding day and every function around it.", slugs: ["noor-bridal-set", "noor-drop-earrings", "ayla-solitaire-ring", "seher-pendant"] },
  { slug: "everyday-silver", name: "Everyday Silver", line: "SILVER", description: "Light sterling silver pieces under Rs 8,000, made to be worn every day.", rule: { line: "SILVER", maxPriceMinor: 800_000 } },
  { slug: "gold-tones", name: "Gold Tones", line: "FASHION", description: "Warm 18k gold-plated pieces that layer and stack.", slugs: ["mehr-layered-chain", "zara-hoops", "sana-cuff", "rida-charm-necklace"] },
  { slug: "under-rs-2000", name: "Under Rs 2,000", line: "FASHION", description: "Fashion jewelry under Rs 2,000, in stock now.", rule: { line: "FASHION", maxPriceMinor: 200_000, inStockOnly: true } },
];

/** Demo shoppers who leave the seeded reviews. */
export const sampleReviewers = [
  { name: "Ayesha K.", city: "Lahore" },
  { name: "Hira S.", city: "Karachi" },
  { name: "Maham R.", city: "Islamabad" },
  { name: "Zainab A.", city: "Rawalpindi" },
  { name: "Sana M.", city: "Faisalabad" },
  { name: "Iqra T.", city: "Multan" },
  { name: "Fatima N.", city: "Peshawar" },
  { name: "Mehwish B.", city: "Lahore" },
];

/**
 * Whole-star ratings for `count` reviews whose average is as close to `rating` as whole stars allow.
 * Highest first: the seed dates them newest first, so the latest reviews reflect the average.
 */
export function ratingsFor(rating: number, count: number) {
  const deficit = 5 * count - Math.round(rating * count);
  const lower = deficit % count;
  return Array.from({ length: count }, (_, i) => 5 - Math.floor(deficit / count) - (i >= count - lower ? 1 : 0));
}

export const sampleReviewTexts = [
  "Even prettier in person. Arrived in two days in a lovely box.",
  "Wear it every day and it still looks new. Ordering another as a gift.",
  "Beautiful finish. Delivery took four days but the rider called ahead.",
  "Exactly like the photos. Packaging felt really premium.",
  "Bought it for my sister's mehndi and everyone asked where it was from.",
  "Light and comfortable. I forget I am wearing it.",
];
