import "server-only";
import { db } from "@/lib/db";
import { audit } from "@/lib/staff/audit";
import type { Staff } from "@/lib/staff/session";
import { IMPORT_LIMITS, readImport, type ImportCategory, type ImportPlan } from "./bulk-import";
import { ProductSaveError, skuClash, writeProduct } from "./products";

/**
 * Bulk upload, the database side (rules in `bulk-import.ts`). A file is checked first (nothing
 * saved), then imported in one transaction: every piece is saved by the product editor's own
 * `writeProduct`, as a draft, with its audit entry, or none is.
 */

export const importCategories = (): Promise<ImportCategory[]> =>
  db.category.findMany({ orderBy: [{ line: "asc" }, { sortOrder: "asc" }], select: { id: true, line: true, slug: true, name: true } });

/** Reads the file and checks it against the shop: SKUs already in use, names already taken. */
export async function checkImport(text: string): Promise<ImportPlan> {
  const plan = readImport(text, await importCategories());
  if (plan.errors.length) return plan;
  const skus = plan.pieces.flatMap((p) => p.input.variants.map((v, i) => ({ sku: v.sku, row: p.rows[i] }))).filter((v) => v.sku);
  if (skus.length) {
    const taken = new Set((await db.variant.findMany({ where: { sku: { in: skus.map((s) => s.sku) } }, select: { sku: true } })).map((v) => v.sku));
    for (const s of skus) if (taken.has(s.sku)) plan.errors.push({ row: s.row, column: "sku", message: `${s.sku} is already used by a piece in the shop. Change it, or leave it blank to number it automatically.` });
  }
  const names = await db.product.findMany({ where: { name: { in: plan.pieces.map((p) => p.input.name), mode: "insensitive" } }, select: { name: true } });
  for (const n of names) plan.warnings.push(`A piece called “${n.name}” is already in the shop; this file adds another one.`);
  if (plan.errors.length) plan.pieces = [];
  return plan;
}

export class ImportError extends Error {}

/** Imports a checked file: all pieces as drafts, in one transaction. Returns each new piece's id by handle. */
export async function importProducts(staff: Staff, text: string, fileName: string) {
  const plan = await checkImport(text);
  if (plan.errors.length || !plan.pieces.length) throw new ImportError("The file has problems. Check it again and fix the rows listed.");
  try {
    return await db.$transaction(
      async (tx) => {
        const created: { handle: string; id: string; name: string }[] = [];
        for (const piece of plan.pieces) {
          try {
            const saved = await writeProduct(tx, staff, null, piece.input, "save", null);
            created.push({ handle: piece.handle, id: saved.id, name: piece.input.name });
          } catch (error) {
            if (error instanceof ProductSaveError) throw new ImportError(`Row ${piece.rows[0]} (${piece.handle}): ${error.message}`);
            throw error;
          }
        }
        await audit(tx, {
          staffId: staff.id,
          action: "product.import",
          entity: "Product",
          entityId: created[0].id,
          after: { file: fileName.slice(0, 120), rows: plan.rowCount, pieces: created.length, ids: created.map((c) => c.id) },
        });
        return created;
      },
      // Up to 200 pieces in one go: allow longer than a single save.
      { maxWait: 10_000, timeout: Math.max(20_000, plan.pieces.length * 600) },
    );
  } catch (error) {
    throw skuClash(error);
  }
}

export { IMPORT_LIMITS };
