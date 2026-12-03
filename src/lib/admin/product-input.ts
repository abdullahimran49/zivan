import { z } from "zod";

/**
 * Reading the product editor's form. Pure: no database, so the rules are unit-tested and the
 * server action only adds the checks that need data (unique SKUs, permissions, stale edits).
 *
 * Staff type money in rupees ("1,850" or "1850.50") and weight in grams ("4.2"); we store integer
 * paisa and milligrams.
 */

/** "1,850" / "Rs 1,850.50" / "1850" -> paisa, or null when blank. NaN when unreadable. */
export function parseRupees(input: string | null | undefined): number | null {
  const s = (input ?? "").trim().replace(/^rs\.?\s*/i, "").replace(/,/g, "");
  if (s === "") return null;
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return Number.NaN;
  const [whole, frac = ""] = s.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

/** "4.25" grams -> 4250 mg, or null when blank. NaN when unreadable. */
export function parseGrams(input: string | null | undefined): number | null {
  const s = (input ?? "").trim().replace(/\s*g$/i, "");
  if (s === "") return null;
  if (!/^\d{1,5}(\.\d{1,3})?$/.test(s)) return Number.NaN;
  const [whole, frac = ""] = s.split(".");
  return Number(whole) * 1000 + Number(frac.padEnd(3, "0"));
}

/** paisa -> "1850" or "1850.50" for an input's value. */
export const rupeesValue = (paisa: number | null | undefined) =>
  paisa == null ? "" : paisa % 100 === 0 ? String(paisa / 100) : (paisa / 100).toFixed(2);

/** mg -> "4.25" for an input's value. */
export const gramsValue = (mg: number | null | undefined) => (mg == null ? "" : String(mg / 1000));

/** "Zara Hoops (Gold)" -> "zara-hoops-gold". Latin letters and digits only; Urdu names fall back to "piece". */
export function slugify(name: string) {
  const slug = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");
  return slug || "piece";
}

const categoryCodes: Record<string, string> = { rings: "RNG", necklaces: "NCK", earrings: "EAR", bracelets: "BRC", anklets: "ANK", sets: "SET" };

/** SKU prefix in the plan's format: ZV-SLV-RNG- / ZV-FSH-EAR-. */
export function skuPrefix(line: "SILVER" | "FASHION", categorySlug: string) {
  const cat = categoryCodes[categorySlug] ?? categorySlug.replace(/[^a-z]/gi, "").slice(0, 3).toUpperCase().padEnd(3, "X");
  return `ZV-${line === "SILVER" ? "SLV" : "FSH"}-${cat}-`;
}

/** The next free SKU for a prefix, given SKUs already used: ZV-SLV-RNG-0042 -> ...-0043. */
export function nextSku(prefix: string, used: string[]) {
  const max = used.reduce((m, sku) => {
    const n = sku.startsWith(prefix) ? Number(sku.slice(prefix.length)) : Number.NaN;
    return Number.isInteger(n) && n > m ? n : m;
  }, 0);
  return `${prefix}${String(max + 1).padStart(4, "0")}`;
}

export const MAX_VARIANTS = 30;
export const MAX_STOCK = 9999;

const text = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters.`);
const optional = (max: number) => text(max).transform((s) => (s === "" ? null : s));
const money = (label: string) =>
  z
    .string()
    .transform(parseRupees)
    .refine((v) => v === null || Number.isFinite(v), `Enter ${label} in rupees, like 1850.`);

const variantSchema = z
  .object({
    id: z.string().max(40).optional().transform((s) => s || undefined),
    sku: z
      .string()
      .trim()
      .toUpperCase()
      .max(40)
      .refine((s) => s === "" || /^[A-Z0-9][A-Z0-9-]*$/.test(s), "Use letters, numbers and dashes."),
    size: optional(40),
    colour: optional(40),
    price: money("the price"),
    compareAt: money("the old price"),
    cost: money("the cost"),
    weight: z
      .string()
      .transform(parseGrams)
      .refine((v) => v === null || Number.isFinite(v), "Enter the weight in grams, like 4.2."),
    stock: z.coerce.number({ error: "Enter a whole number." }).int("Enter a whole number.").min(0, "Stock cannot be below 0.").max(MAX_STOCK),
    stockWas: z.coerce.number().int().min(0).default(0),
  })
  .superRefine((v, ctx) => {
    if (v.compareAt !== null && v.price !== null && v.compareAt <= v.price) {
      ctx.addIssue({ code: "custom", path: ["compareAt"], message: "The old price must be higher than the price." });
    }
  });

export const productSchema = z
  .object({
    name: text(120).min(2, "Give the piece a name."),
    line: z.enum(["SILVER", "FASHION"], { error: "Choose a line." }),
    categoryId: z.string().min(1, "Choose a category."),
    description: text(4000),
    pricingMode: z.enum(["FIXED", "SILVER_RATE"]),
    makingCharge: money("the making charge"),
    metal: optional(80),
    purity: optional(20),
    plating: optional(80),
    stone: optional(80),
    nickelFree: z.boolean(),
    dimensions: optional(120),
    careNotes: optional(500),
    inTheBox: optional(200),
    seoTitle: optional(70),
    seoDescription: optional(170),
    variants: z.array(variantSchema).min(1, "Add at least one size or option.").max(MAX_VARIANTS),
  })
  .superRefine((p, ctx) => {
    const skus = new Set<string>();
    p.variants.forEach((v, i) => {
      if (p.pricingMode === "FIXED" && (v.price === null || v.price <= 0)) {
        ctx.addIssue({ code: "custom", path: ["variants", i, "price"], message: "Enter the price." });
      }
      if (p.pricingMode === "SILVER_RATE" && (v.weight === null || v.weight <= 0)) {
        ctx.addIssue({ code: "custom", path: ["variants", i, "weight"], message: "Silver-rate pieces need a weight." });
      }
      if (v.sku) {
        if (skus.has(v.sku)) ctx.addIssue({ code: "custom", path: ["variants", i, "sku"], message: "Each SKU must be different." });
        skus.add(v.sku);
      }
    });
    if (p.variants.length > 1 && p.variants.some((v) => !v.size && !v.colour)) {
      p.variants.forEach((v, i) => {
        if (!v.size && !v.colour) ctx.addIssue({ code: "custom", path: ["variants", i, "size"], message: "Name the size or colour so shoppers can choose." });
      });
    }
    if (p.pricingMode === "SILVER_RATE" && p.line !== "SILVER") {
      ctx.addIssue({ code: "custom", path: ["pricingMode"], message: "Only Silver pieces can follow the silver rate." });
    }
    if (p.pricingMode === "SILVER_RATE" && (p.makingCharge === null || p.makingCharge < 0)) {
      ctx.addIssue({ code: "custom", path: ["makingCharge"], message: "Enter the making charge (0 if none)." });
    }
  });

export type ProductInput = z.output<typeof productSchema>;
export type VariantInput = ProductInput["variants"][number];

/** FormData -> the shape productSchema reads. Variant fields are named v.<row>.<field>. */
export function formToProduct(form: FormData) {
  const rows = new Map<number, Record<string, string>>();
  for (const [key, value] of form.entries()) {
    const m = /^v\.(\d{1,2})\.(\w+)$/.exec(key);
    if (!m || typeof value !== "string") continue;
    const row = rows.get(Number(m[1])) ?? {};
    row[m[2]] = value;
    rows.set(Number(m[1]), row);
  }
  const s = (k: string) => (typeof form.get(k) === "string" ? (form.get(k) as string) : "");
  return {
    name: s("name"),
    line: s("line"),
    categoryId: s("categoryId"),
    description: s("description"),
    pricingMode: s("pricingMode") || "FIXED",
    makingCharge: s("makingCharge"),
    metal: s("metal"),
    purity: s("purity"),
    plating: s("plating"),
    stone: s("stone"),
    nickelFree: form.get("nickelFree") === "on",
    dimensions: s("dimensions"),
    careNotes: s("careNotes"),
    inTheBox: s("inTheBox"),
    seoTitle: s("seoTitle"),
    seoDescription: s("seoDescription"),
    variants: [...rows.entries()]
      .sort(([a], [b]) => a - b)
      .map(([, r]) => ({
        id: r.id ?? "",
        sku: r.sku ?? "",
        size: r.size ?? "",
        colour: r.colour ?? "",
        price: r.price ?? "",
        compareAt: r.compareAt ?? "",
        cost: r.cost ?? "",
        weight: r.weight ?? "",
        stock: r.stock ?? "",
        stockWas: r.stockWas ?? "0",
      })),
  };
}

/** Zod issues -> { "name": "...", "variants.0.price": "..." }, first message per field. */
export function fieldErrors(error: z.ZodError) {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}
