/**
 * Sample catalog for design mockups only. Replaced by database queries once Neon is connected
 * and real products and photos arrive. Prices are integer paisa.
 */
import { rupees } from "./money";

export type Line = "silver" | "fashion";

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
};

export type JewelShape = "ring" | "earring" | "necklace" | "bracelet" | "anklet" | "set";

export const lines: Record<Line, { name: string; href: string; tagline: string }> = {
  silver: {
    name: "Silver Jewelry",
    href: "/silver",
    tagline: "925 sterling silver, made to last a lifetime",
  },
  fashion: {
    name: "Fashion Jewelry",
    href: "/fashion",
    tagline: "Gold-plated pieces for every outfit and occasion",
  },
};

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

export const products: SampleProduct[] = [
  { slug: "halo-band-ring", name: "Halo Band Ring", line: "silver", category: "rings", material: "925 Sterling Silver", priceMinor: rupees(4950), badge: "New", shape: "ring" },
  { slug: "noor-drop-earrings", name: "Noor Drop Earrings", line: "silver", category: "earrings", material: "925 Sterling Silver, rhodium", priceMinor: rupees(6450), badge: "Bestseller", shape: "earring" },
  { slug: "seher-pendant", name: "Seher Pendant Necklace", line: "silver", category: "necklaces", material: "925 Sterling Silver, zircon", priceMinor: rupees(8950), shape: "necklace" },
  { slug: "rawan-cuff", name: "Rawan Cuff", line: "silver", category: "bracelets", material: "925 Sterling Silver", priceMinor: rupees(11500), badge: "Low stock", shape: "bracelet" },
  { slug: "zara-hoops", name: "Zara Hoops", line: "fashion", category: "earrings", material: "18k gold-plated brass, nickel-free", priceMinor: rupees(1850), badge: "New", shape: "earring" },
  { slug: "mehr-layered-chain", name: "Mehr Layered Chain", line: "fashion", category: "necklaces", material: "18k gold-plated brass", priceMinor: rupees(2450), compareAtMinor: rupees(2950), shape: "necklace" },
  { slug: "laila-stack-rings", name: "Laila Stack Rings, set of 3", line: "fashion", category: "rings", material: "Gold-plated stainless steel", priceMinor: rupees(1650), badge: "Bestseller", shape: "ring" },
  { slug: "ghungroo-anklet", name: "Ghungroo Anklet", line: "fashion", category: "anklets", material: "Oxidised alloy, nickel-free", priceMinor: rupees(1250), shape: "anklet" },
];

export const newIn = products.filter((p) => p.badge === "New").concat(products.slice(2, 4), products.slice(5, 7));
export const bestsellers = [products[1], products[6], products[3], products[5]];
