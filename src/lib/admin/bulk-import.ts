/**
 * Bulk upload (plan v2, v1.1): many pieces from one spreadsheet (saved as CSV from Excel or Google
 * Sheets), with their photos from a folder. Pure, so every rule is tested without a database:
 * reading the file, grouping rows into pieces, turning each piece into exactly what the product
 * editor would send (then checked by the editor's own `productSchema`), and matching photo files.
 *
 * One row per size or option. Rows with the same `handle` are one piece; the piece's own columns
 * (name, line, category, materials…) are read from its rows and may be left blank after the first.
 * Imported pieces are always drafts: staff check them, then put them live from the products list.
 */
import type { z } from "zod";
import { productSchema, slugify } from "./product-input";

export const IMPORT_LIMITS = {
  /** Largest file accepted (characters). */
  chars: 2_000_000,
  /** Rows of sizes and options in one file. */
  rows: 2000,
  /** Pieces in one file: one import is one transaction. */
  pieces: 200,
} as const;

type Field = {
  key: string;
  /** Header names accepted for this column (compared without case, spaces, dashes or underscores). */
  names: string[];
  /** A column of the piece (same on all its rows) rather than of one size. */
  piece: boolean;
  /** What the template's help row says. */
  help: string;
};

export const FIELDS: Field[] = [
  { key: "handle", names: ["handle", "piece", "pieceid", "group"], piece: true, help: "Same on every row of one piece, e.g. zara-hoops. Photos are matched to it." },
  { key: "name", names: ["name", "title", "productname"], piece: true, help: "The piece's name, e.g. Zara Hoops." },
  { key: "line", names: ["line"], piece: true, help: "Silver or Fashion." },
  { key: "category", names: ["category", "type"], piece: true, help: "Rings, Necklaces, Earrings, Bracelets, Anklets or Sets." },
  { key: "description", names: ["description", "body"], piece: true, help: "What shoppers read on the piece's page." },
  { key: "metal", names: ["metal", "material", "basemetal"], piece: true, help: "e.g. 925 Sterling Silver, Brass, Stainless steel." },
  { key: "purity", names: ["purity"], piece: true, help: "e.g. 925." },
  { key: "plating", names: ["plating"], piece: true, help: "e.g. Rhodium, 18k gold." },
  { key: "stone", names: ["stone", "stones"], piece: true, help: "e.g. Zircon, Kundan." },
  { key: "nickelFree", names: ["nickelfree"], piece: true, help: "Yes or No." },
  { key: "dimensions", names: ["dimensions", "size details"], piece: true, help: "e.g. Drop 32 mm." },
  { key: "careNotes", names: ["care", "carenotes"], piece: true, help: "How to look after it." },
  { key: "inTheBox", names: ["inthebox", "box"], piece: true, help: "e.g. Pouch, box, authenticity card." },
  { key: "pricingMode", names: ["pricing", "pricingmode"], piece: true, help: "Fixed (the price column), or Silver rate (weight x today's rate + making charge)." },
  { key: "makingCharge", names: ["makingcharge", "making"], piece: true, help: "Silver rate only: rupees added to the silver value." },
  { key: "seoTitle", names: ["seotitle"], piece: true, help: "Optional: the title search engines show." },
  { key: "seoDescription", names: ["seodescription"], piece: true, help: "Optional: the summary search engines show." },
  { key: "size", names: ["size", "ringsize", "length"], piece: false, help: "Ring size or chain length; blank for one-size pieces." },
  { key: "colour", names: ["colour", "color"], piece: false, help: "Optional colour of this option." },
  { key: "sku", names: ["sku", "code"], piece: false, help: "Blank to number it automatically (ZV-SLV-RNG-0001)." },
  { key: "price", names: ["price", "pricers", "price(rs)"], piece: false, help: "Rupees, e.g. 1850. Not needed for Silver rate." },
  { key: "compareAt", names: ["compareat", "oldprice", "wasprice", "compareatprice"], piece: false, help: "Optional old price, higher than the price, to show a sale." },
  { key: "cost", names: ["cost", "costprice"], piece: false, help: "Optional, private: what the piece cost (Owners and Managers only)." },
  { key: "weight", names: ["weight", "weightg", "weight(g)", "grams"], piece: false, help: "Grams, e.g. 4.2. Needed for Silver rate." },
  { key: "stock", names: ["stock", "quantity", "qty", "inventory"], piece: false, help: "Whole number in stock now." },
];

const REQUIRED = ["handle", "name", "line", "category"] as const;

export type ImportCategory = { id: string; line: "SILVER" | "FASHION"; slug: string; name: string };
export type RowError = { row: number; column?: string; message: string };
/** One piece ready to save: the editor's own input, and where it came from. */
export type PlannedPiece = { handle: string; rows: number[]; input: z.output<typeof productSchema>; categoryName: string };
export type ImportPlan = { pieces: PlannedPiece[]; errors: RowError[]; warnings: string[]; rowCount: number };

const squash = (header: string) => header.toLowerCase().replace(/[\s_-]+/g, "");

/**
 * Reads CSV (RFC 4180): quoted cells may hold commas, quotes ("") and line breaks. The separator is
 * whichever of comma, semicolon or tab the header row uses most (Excel in some regions saves with
 * semicolons). A byte-order mark is ignored. Blank lines are skipped.
 */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.slice(0, src.search(/\r?\n|$/));
  const counts = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length] as const);
  const sep = counts.reduce((best, c) => (c[1] > best[1] ? c : best))[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

function lineOf(value: string): "SILVER" | "FASHION" | null {
  const v = value.trim().toLowerCase();
  if (/^silver( jewel(le)?ry)?$|^925$|^chandi$/.test(v)) return "SILVER";
  if (/^fashion( jewel(le)?ry)?$/.test(v)) return "FASHION";
  return null;
}

function yesNo(value: string): boolean | null {
  const v = value.trim().toLowerCase();
  if (v === "" || /^(no|n|false|0|nahi)$/.test(v)) return false;
  if (/^(yes|y|true|1|haan|ha)$/.test(v)) return true;
  return null;
}

function pricingOf(value: string): "FIXED" | "SILVER_RATE" | null {
  const v = squash(value);
  if (v === "" || v === "fixed") return "FIXED";
  if (v === "silverrate" || v === "silver" || v === "rate") return "SILVER_RATE";
  return null;
}

/** A category of this line by its slug or name, forgiving case and singular ("ring" → rings). */
function categoryOf(value: string, line: "SILVER" | "FASHION", categories: ImportCategory[]) {
  const v = slugify(value);
  return categories.find((c) => c.line === line && (c.slug === v || slugify(c.name) === v || c.slug === `${v}s` || c.slug.replace(/s$/, "") === v)) ?? null;
}

/** The editor's field names, as the spreadsheet's column names, for error messages. */
const COLUMN_OF: Record<string, string> = { categoryId: "category", makingCharge: "making_charge", compareAt: "compare_at", weight: "weight_g", nickelFree: "nickel_free", careNotes: "care", inTheBox: "in_the_box", pricingMode: "pricing" };

/**
 * Reads a whole file into pieces ready to save, or row-by-row problems. Nothing is saved when there
 * is any error, so staff fix the file and try again.
 */
export function readImport(text: string, categories: ImportCategory[]): ImportPlan {
  const errors: RowError[] = [];
  const warnings: string[] = [];
  const plan = (pieces: PlannedPiece[] = [], rowCount = 0): ImportPlan => ({ pieces, errors, warnings, rowCount });
  if (text.length > IMPORT_LIMITS.chars) return (errors.push({ row: 0, message: "This file is too large. Split it into smaller files of up to 200 pieces." }), plan());

  const table = parseCsv(text);
  if (table.length < 2) return (errors.push({ row: 0, message: "The file has no rows of pieces. Use the template: a header row, then one row per size or option." }), plan());
  const [header, ...body] = table;
  if (body.length > IMPORT_LIMITS.rows) return (errors.push({ row: 0, message: `A file can have up to ${IMPORT_LIMITS.rows} rows. Split it into smaller files.` }), plan());

  // Columns: by header name, in any order.
  const index = new Map<string, number>();
  header.forEach((h, i) => {
    const field = FIELDS.find((f) => f.names.some((n) => squash(n) === squash(h)));
    if (!field) {
      if (h.trim()) warnings.push(`The column “${h.trim().slice(0, 40)}” is not one we read, so it was left out.`);
    } else if (index.has(field.key)) errors.push({ row: 1, column: h.trim(), message: `Two columns are both read as “${field.key}”. Keep one.` });
    else index.set(field.key, i);
  });
  for (const key of REQUIRED) if (!index.has(key)) errors.push({ row: 1, column: key, message: `The file needs a “${key}” column.` });
  if (!index.has("price") && !index.has("weight")) errors.push({ row: 1, column: "price", message: "The file needs a “price” column (or “weight_g” for silver-rate pieces)." });
  if (errors.length) return plan();

  const cell = (row: string[], key: string) => {
    const i = index.get(key);
    return i === undefined ? "" : (row[i] ?? "").trim();
  };

  // Rows into pieces by handle, keeping each row's number as staff see it in their spreadsheet.
  const groups = new Map<string, { rows: number[]; cells: string[][] }>();
  body.forEach((row, i) => {
    const rowNo = i + 2;
    const raw = cell(row, "handle");
    if (!raw) return errors.push({ row: rowNo, column: "handle", message: "Every row needs a handle: the same word on every row of one piece." });
    const handle = slugify(raw);
    const g = groups.get(handle) ?? { rows: [], cells: [] };
    g.rows.push(rowNo);
    g.cells.push(row);
    groups.set(handle, g);
  });
  if (groups.size > IMPORT_LIMITS.pieces) {
    errors.push({ row: 0, message: `A file can have up to ${IMPORT_LIMITS.pieces} pieces; this one has ${groups.size}. Split it into smaller files.` });
    return plan([], body.length);
  }

  const pieces: PlannedPiece[] = [];
  for (const [handle, g] of groups) {
    const before = errors.length;
    // A piece's own column: its first filled value; a different value on a later row is a mistake.
    const pieceValue = (key: string) => {
      let value = "";
      let from = 0;
      g.cells.forEach((row, j) => {
        const v = cell(row, key);
        if (!v) return;
        if (!value) {
          value = v;
          from = g.rows[j];
        } else if (v !== value) errors.push({ row: g.rows[j], column: key, message: `Different from row ${from} for the same piece (${handle}). Fill it on one row, or make the rows match.` });
      });
      return { value, row: from || g.rows[0] };
    };
    const name = pieceValue("name");
    const lineCell = pieceValue("line");
    const categoryCell = pieceValue("category");
    const pricing = pieceValue("pricingMode");
    const nickel = pieceValue("nickelFree");

    const line = lineOf(lineCell.value);
    if (!lineCell.value) errors.push({ row: lineCell.row, column: "line", message: "Say which line: Silver or Fashion." });
    else if (!line) errors.push({ row: lineCell.row, column: "line", message: `“${lineCell.value}” is not a line. Use Silver or Fashion.` });
    const category = line ? categoryOf(categoryCell.value, line, categories) : null;
    if (line && !category) {
      const names = categories.filter((c) => c.line === line).map((c) => c.name).join(", ");
      errors.push({ row: categoryCell.row, column: "category", message: categoryCell.value ? `“${categoryCell.value}” is not a category of this line. Use one of: ${names}.` : `Choose a category: ${names}.` });
    }
    const pricingMode = pricingOf(pricing.value);
    if (!pricingMode) errors.push({ row: pricing.row, column: "pricing", message: `“${pricing.value}” is not a way of pricing. Use Fixed or Silver rate.` });
    const nickelFree = yesNo(nickel.value);
    if (nickelFree === null) errors.push({ row: nickel.row, column: "nickel_free", message: `“${nickel.value}” should be Yes or No.` });
    if (errors.length > before) continue;

    // Exactly what the product editor sends, so the editor's own rules check it.
    const raw = {
      name: name.value,
      line,
      categoryId: category!.id,
      description: pieceValue("description").value,
      pricingMode,
      makingCharge: pieceValue("makingCharge").value,
      metal: pieceValue("metal").value,
      purity: pieceValue("purity").value,
      plating: pieceValue("plating").value,
      stone: pieceValue("stone").value,
      nickelFree,
      dimensions: pieceValue("dimensions").value,
      careNotes: pieceValue("careNotes").value,
      inTheBox: pieceValue("inTheBox").value,
      seoTitle: pieceValue("seoTitle").value,
      seoDescription: pieceValue("seoDescription").value,
      variants: g.cells.map((row) => ({
        sku: cell(row, "sku"),
        size: cell(row, "size"),
        colour: cell(row, "colour"),
        price: cell(row, "price"),
        compareAt: cell(row, "compareAt"),
        cost: cell(row, "cost"),
        weight: cell(row, "weight"),
        stock: cell(row, "stock") || "0",
        stockWas: "0",
      })),
    };
    if (errors.length > before) continue;
    const parsed = productSchema.safeParse(raw);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const [first, i, field] = issue.path as (string | number)[];
        const isVariant = first === "variants" && typeof i === "number";
        const key = String(isVariant ? (field ?? "variants") : first);
        errors.push({ row: isVariant ? g.rows[i] : g.rows[0], column: COLUMN_OF[key] ?? key, message: issue.message });
      }
      continue;
    }
    pieces.push({ handle, rows: g.rows, input: parsed.data, categoryName: category!.name });
  }

  // The same SKU on two pieces of this file (each piece's own SKUs are checked by the editor's rules).
  const skuRow = new Map<string, number>();
  for (const p of pieces)
    p.input.variants.forEach((v, i) => {
      if (!v.sku) return;
      const seen = skuRow.get(v.sku);
      if (seen) errors.push({ row: p.rows[i], column: "sku", message: `${v.sku} is also on row ${seen}. Each SKU must be different.` });
      else skuRow.set(v.sku, p.rows[i]);
    });

  errors.sort((a, b) => a.row - b.row);
  return plan(errors.length ? [] : pieces, body.length);
}

/** The template: the header row, then two example pieces (the second in two ring sizes). */
export const TEMPLATE_HEADER = FIELDS.map((f) => (f.key === "weight" ? "weight_g" : f.key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)));
export const TEMPLATE_ROWS: string[][] = [
  ["zara-hoops", "Zara Hoops", "Fashion", "Earrings", "Light everyday hoops.", "Brass", "", "18k gold", "", "Yes", "Diameter 25 mm", "Keep dry; store in the pouch.", "Pouch", "Fixed", "", "", "", "", "", "", "1850", "", "", "", "12"],
  ["ayla-ring", "Ayla Solitaire Ring", "Silver", "Rings", "A single zircon on a fine band.", "925 Sterling Silver", "925", "Rhodium", "Zircon", "Yes", "", "", "Box and authenticity card", "Fixed", "", "", "", "6", "", "", "7450", "", "", "2.1", "3"],
  ["ayla-ring", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "7", "", "", "7450", "", "", "2.2", "4"],
];

// ─── Photos ──────────────────────────────────────────────────────────────────

export const PHOTO_TYPES = /\.(jpe?g|png|webp|heic|heif)$/i;
/** Photos one piece may have (as the editor allows). */
export const MAX_PIECE_PHOTOS = 12;

export type PhotoFile = { name: string; path: string };
export type PhotoMatch = { file: number; order: number; worn: boolean };

/**
 * Matches photo files to pieces. Either name each file after the piece's handle ("zara-hoops.jpg",
 * "zara-hoops-2.jpg", "zara-hoops-3-worn.jpg"), or put each piece's photos in a folder named after
 * its handle ("zara-hoops/1.jpg"). A file is a worn shot when its name says "worn". Photos keep
 * their number's order; the first is the piece's main photo.
 */
export function matchPhotos(files: PhotoFile[], handles: string[]) {
  const known = new Set(handles);
  const byHandle = new Map<string, PhotoMatch[]>();
  const unmatched: string[] = [];
  files.forEach((f, file) => {
    if (!PHOTO_TYPES.test(f.name)) return;
    const name = slugify(f.name.replace(/\.[^.]+$/, ""));
    const folder = f.path.split("/").slice(-2, -1)[0];
    let handle = folder && known.has(slugify(folder)) ? slugify(folder) : null;
    // In a piece's folder the whole name is its number; otherwise what follows the handle is.
    let rest = name;
    if (!handle) {
      // Longest handle the file name starts with, so "ayla-ring-2" is not taken for a piece "ayla".
      handle = [...known].filter((h) => name === h || name.startsWith(`${h}-`)).sort((a, b) => b.length - a.length)[0] ?? null;
      rest = handle ? name.slice(handle.length) : name;
    }
    if (!handle) return unmatched.push(f.path || f.name);
    const order = Number(/\d+/.exec(rest)?.[0] ?? 0);
    const worn = /(^|-)worn(-|$)/.test(rest);
    byHandle.set(handle, [...(byHandle.get(handle) ?? []), { file, order, worn }]);
  });
  // By number; with no numbers, packshots before worn shots. The first is the piece's main photo.
  for (const list of byHandle.values()) list.sort((a, b) => a.order - b.order || Number(a.worn) - Number(b.worn));
  const tooMany = [...byHandle].filter(([, list]) => list.length > MAX_PIECE_PHOTOS).map(([h]) => h);
  for (const h of tooMany) byHandle.set(h, byHandle.get(h)!.slice(0, MAX_PIECE_PHOTOS));
  return { byHandle, unmatched, tooMany };
}
