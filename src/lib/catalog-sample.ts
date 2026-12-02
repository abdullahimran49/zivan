/**
 * Sample catalog for design mockups only. Replaced by database queries once Neon is connected
 * and real products and photos arrive. Prices are integer paisa, weights integer milligrams.
 */
import { rupees } from "./money";

export type Line = "silver" | "fashion";

export type JewelShape = "ring" | "earring" | "necklace" | "bracelet" | "anklet" | "set";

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
  rating?: number;
  reviewCount?: number;
  /** Lower is newer. Used by the "Newest" sort. */
  age: number;
};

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

export const categories: { name: string; slug: string; shape: JewelShape }[] = [
  { name: "Rings", slug: "rings", shape: "ring" },
  { name: "Necklaces", slug: "necklaces", shape: "necklace" },
  { name: "Earrings", slug: "earrings", shape: "earring" },
  { name: "Bracelets", slug: "bracelets", shape: "bracelet" },
  { name: "Anklets", slug: "anklets", shape: "anklet" },
  { name: "Sets", slug: "sets", shape: "set" },
];

export const priceBands = [
  { label: "Under Rs 3,000", maxMinor: rupees(3000) },
  { label: "Under Rs 5,000", maxMinor: rupees(5000) },
  { label: "Under Rs 10,000", maxMinor: rupees(10000) },
  { label: "Luxury gifts", maxMinor: undefined },
];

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
    slug: "noor-drop-earrings", name: "Noor Drop Earrings", line: "silver", category: "earrings", material: "925 Sterling Silver, rhodium",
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
    slug: "zara-hoops", name: "Zara Hoops", line: "fashion", category: "earrings", material: "18k gold-plated brass, nickel-free",
    priceMinor: rupees(1850), badge: "New", shape: "earring", stock: 30, age: 1, rating: 4.7, reviewCount: 41,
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
    priceMinor: rupees(1250), shape: "anklet", stock: 22, age: 11, rating: 4.4, reviewCount: 19,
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

export const newIn = products.filter((p) => p.badge === "New").slice(0, 4);
export const bestsellers = ["noor-drop-earrings", "laila-stack-rings", "rawan-cuff", "mehr-layered-chain"].map(
  (slug) => products.find((p) => p.slug === slug)!,
);

export const productHref = (p: Pick<SampleProduct, "line" | "category" | "slug">) => `/${p.line}/${p.category}/${p.slug}`;

export const categoryBySlug = (slug: string) => categories.find((c) => c.slug === slug);

export function productsFor(line: Line, category?: string) {
  return products.filter((p) => p.line === line && (!category || p.category === category));
}

export function findProduct(line: string, category: string, slug: string) {
  return products.find((p) => p.line === line && p.category === category && p.slug === slug);
}

/** Same category first, then the rest of the line. */
export function relatedTo(product: SampleProduct, count = 4) {
  const others = products.filter((p) => p.line === product.line && p.slug !== product.slug);
  return [...others.filter((p) => p.category === product.category), ...others.filter((p) => p.category !== product.category)].slice(0, count);
}
