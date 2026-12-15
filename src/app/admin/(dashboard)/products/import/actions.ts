"use server";

import { updateTag } from "next/cache";
import { IMPORT_LIMITS, type RowError } from "@/lib/admin/bulk-import";
import { checkImport, ImportError, importProducts } from "@/lib/admin/product-import";
import { ProductSaveError } from "@/lib/admin/products";
import { CATALOG_TAG } from "@/lib/catalog";
import { formatPKR } from "@/lib/money";
import { requireStaff } from "@/lib/staff/session";

/** One piece as the check shows it: what will be created. */
export type PreviewPiece = { handle: string; name: string; line: string; category: string; options: number; price: string; stock: number; rows: string };
export type CheckState = { error?: string; fileName?: string; pieces?: PreviewPiece[]; errors?: RowError[]; warnings?: string[]; rowCount?: number };
export type ImportState = { error?: string; created?: { handle: string; id: string; name: string }[] };

async function readFile(form: FormData): Promise<{ text: string; name: string } | { error: string }> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose the spreadsheet, saved as a CSV file." };
  if (file.size > IMPORT_LIMITS.chars * 2) return { error: "This file is too large. Split it into smaller files of up to 200 pieces." };
  if (/\.(xlsx?|ods|numbers)$/i.test(file.name)) return { error: "This is a spreadsheet file, not CSV. In Excel choose File → Save As → CSV UTF-8; in Google Sheets, File → Download → CSV." };
  const text = await file.text();
  if (text.includes("�")) return { error: "Some letters in this file could not be read. Save it as “CSV UTF-8” (Excel) or download it as CSV from Google Sheets, then try again." };
  return { text, name: file.name };
}

/** Checks a file without saving anything: the pieces it would create, or the rows to fix. */
export async function checkImportAction(form: FormData): Promise<CheckState> {
  await requireStaff("catalog.edit");
  const file = await readFile(form);
  if ("error" in file) return { error: file.error };
  const plan = await checkImport(file.text);
  const pieces = plan.pieces.map((p) => {
    const prices = p.input.variants.map((v) => v.price).filter((n): n is number => n !== null);
    const low = Math.min(...prices);
    const high = Math.max(...prices);
    return {
      handle: p.handle,
      name: p.input.name,
      line: p.input.line === "SILVER" ? "Silver" : "Fashion",
      category: p.categoryName,
      options: p.input.variants.length,
      price: p.input.pricingMode === "SILVER_RATE" ? "Silver rate" : low === high ? formatPKR(low) : `${formatPKR(low)}–${formatPKR(high)}`,
      stock: p.input.variants.reduce((n, v) => n + v.stock, 0),
      rows: p.rows.length === 1 ? String(p.rows[0]) : `${p.rows[0]}–${p.rows[p.rows.length - 1]}`,
    };
  });
  return { fileName: file.name, pieces, errors: plan.errors, warnings: plan.warnings, rowCount: plan.rowCount };
}

/** Imports the file: every piece as a draft, all or none. Photos follow, one by one, from the browser. */
export async function importAction(form: FormData): Promise<ImportState> {
  const staff = await requireStaff("catalog.edit");
  const file = await readFile(form);
  if ("error" in file) return { error: file.error };
  let created;
  try {
    created = await importProducts(staff, file.text, file.name);
  } catch (error) {
    if (error instanceof ImportError || error instanceof ProductSaveError) return { error: error.message };
    throw error;
  }
  updateTag(CATALOG_TAG);
  return { created };
}
