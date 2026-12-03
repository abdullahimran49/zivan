import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { LOW_STOCK } from "@/lib/catalog-types";
import { db } from "@/lib/db";
import { silverPrice } from "@/lib/money";
import { audit } from "@/lib/staff/audit";
import { can } from "@/lib/staff/roles";
import type { Staff } from "@/lib/staff/session";
import { nextSku, skuPrefix, slugify, type ProductInput } from "./product-input";

/**
 * Admin writes to the catalog. Every change runs in one transaction with its audit entry.
 * Callers (server actions) check the session, then refresh the storefront with updateTag(CATALOG_TAG).
 */

export type Intent = "save" | "publish" | "unpublish" | "archive";

export class ProductSaveError extends Error {
  constructor(
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

const TX = { maxWait: 10_000, timeout: 20_000 };

const snapshotInclude = { variants: { orderBy: { sortOrder: "asc" } }, media: { orderBy: { sortOrder: "asc" } } } satisfies Prisma.ProductInclude;

function snapshot(p: Prisma.ProductGetPayload<{ include: typeof snapshotInclude }>) {
  const { media, variants, ...product } = p;
  return { ...product, photos: media.length, variants: variants.map((v) => ({ ...v, reserved: undefined })) }; // holds change by the minute; not an edit
}

async function uniqueSlug(tx: Prisma.TransactionClient, name: string, productId: string | null) {
  const base = slugify(name);
  const taken = new Set(
    (await tx.product.findMany({ where: { slug: { startsWith: base }, NOT: productId ? { id: productId } : undefined }, select: { slug: true } })).map((p) => p.slug),
  );
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

/** Status after this save, and whether the staff member may do it. */
function nextStatus(staff: Staff, current: Prisma.ProductGetPayload<object>["status"] | null, intent: Intent) {
  const publisher = can(staff.role, "catalog.publish");
  if (current && current !== "DRAFT" && !publisher) {
    throw new ProductSaveError("Only an Owner or Manager can change a piece that is live, scheduled or archived.");
  }
  if (intent === "save") return current ?? "DRAFT";
  if (!publisher) throw new ProductSaveError("Only an Owner or Manager can publish, hide or archive pieces.");
  return intent === "publish" ? "LIVE" : intent === "unpublish" ? "DRAFT" : "ARCHIVED";
}

export async function saveProduct(staff: Staff, productId: string | null, input: ProductInput, intent: Intent, updatedAtWas: string | null) {
  const seeCost = can(staff.role, "catalog.cost");

  try {
    return await db.$transaction(async (tx) => {
      const before = productId ? await tx.product.findUnique({ where: { id: productId }, include: snapshotInclude }) : null;
      if (productId && !before) throw new ProductSaveError("This piece no longer exists.");
      if (before && updatedAtWas && before.updatedAt.toISOString() !== updatedAtWas) {
        throw new ProductSaveError("Someone else saved this piece while you were editing. Reload the page to see their changes, then make yours again.");
      }

      const category = await tx.category.findUnique({ where: { id: input.categoryId } });
      if (!category || category.line !== input.line) throw new ProductSaveError("Choose a category from this line.", { categoryId: "Choose a category from this line." });

      const status = nextStatus(staff, before?.status ?? null, intent);
      if (status === "LIVE" && before?.status !== "LIVE") {
        const photos = before?.media ?? [];
        if (photos.length === 0) throw new ProductSaveError("Add at least one photo before putting this piece live.");
        if (photos.some((m) => !m.alt.trim())) throw new ProductSaveError("Describe every photo (alt text) before putting this piece live.");
      }

      let rate: number | null = null;
      if (input.pricingMode === "SILVER_RATE") {
        const latest = await tx.silverRate.findFirst({ orderBy: { createdAt: "desc" } });
        if (!latest) throw new ProductSaveError("Set today's silver rate first, or price this piece by hand.", { pricingMode: "No silver rate is set yet." });
        rate = latest.ratePaisaPerGram;
      }

      // Slug: follows the name while a draft; fixed once a piece has been live, so links keep working.
      const slug = !before || before.status === "DRAFT" ? await uniqueSlug(tx, input.name, productId) : before.slug;

      const data = {
        name: input.name,
        slug,
        line: input.line,
        categoryId: input.categoryId,
        description: input.description,
        status,
        pricingMode: input.pricingMode,
        makingChargeMinor: input.pricingMode === "SILVER_RATE" ? input.makingCharge : null,
        metal: input.metal,
        purity: input.purity,
        plating: input.plating,
        stone: input.stone,
        nickelFree: input.nickelFree,
        dimensions: input.dimensions,
        careNotes: input.careNotes,
        inTheBox: input.inTheBox,
        seoTitle: input.seoTitle,
        seoDescription: input.seoDescription,
      } satisfies Prisma.ProductUncheckedUpdateInput;

      const product = before ? await tx.product.update({ where: { id: before.id }, data }) : await tx.product.create({ data });

      // Variants: update those kept, delete those removed (unless sold), create new ones.
      const existing = new Map((before?.variants ?? []).map((v) => [v.id, v]));
      const keep = new Set(input.variants.map((v) => v.id).filter(Boolean));
      for (const v of input.variants) {
        if (v.id && !existing.has(v.id)) throw new ProductSaveError("One of the sizes was removed by someone else. Reload the page and try again.");
      }
      const removed = [...existing.values()].filter((v) => !keep.has(v.id));
      if (removed.length) {
        const sold = await tx.orderItem.findFirst({ where: { variantId: { in: removed.map((v) => v.id) } }, select: { sku: true } });
        if (sold) throw new ProductSaveError(`${sold.sku} has been ordered before, so it cannot be removed. Set its stock to 0 instead.`);
        await tx.variant.deleteMany({ where: { id: { in: removed.map((v) => v.id) } } });
      }

      const prefix = skuPrefix(input.line, category.slug);
      let usedSkus: string[] | null = null;
      const fields: Record<string, string> = {};
      for (const [i, v] of input.variants.entries()) {
        let sku = v.sku;
        if (!sku) {
          usedSkus ??= (await tx.variant.findMany({ where: { sku: { startsWith: prefix } }, select: { sku: true } })).map((r) => r.sku);
          sku = nextSku(prefix, usedSkus);
          usedSkus.push(sku);
        }
        const priceMinor = input.pricingMode === "SILVER_RATE" ? silverPrice(v.weight!, rate!, input.makingCharge ?? 0) : v.price!;
        const values = {
          sku,
          size: v.size,
          colour: v.colour,
          priceMinor,
          compareAtMinor: v.compareAt !== null && v.compareAt > priceMinor ? v.compareAt : null,
          weightMg: v.weight,
          sortOrder: i,
          isDefault: i === 0,
          ...(seeCost ? { costMinor: v.cost } : {}),
        };
        if (v.id) {
          await tx.variant.update({ where: { id: v.id }, data: values });
          // Stock moves by the change the staff member made, so sales made while they were editing are kept.
          const delta = v.stock - v.stockWas;
          if (delta !== 0) {
            const moved = await tx.$executeRaw`UPDATE "Variant" SET stock = stock + ${delta}::int WHERE id = ${v.id} AND stock + ${delta}::int >= 0`;
            if (moved === 0) fields[`variants.${i}.stock`] = "Stock changed while you were editing (an order came in). Check the number and save again.";
          }
        } else {
          await tx.variant.create({ data: { ...values, productId: product.id, stock: v.stock } });
        }
      }
      if (Object.keys(fields).length) throw new ProductSaveError("Some stock numbers changed while you were editing.", fields);

      const after = await tx.product.findUniqueOrThrow({ where: { id: product.id }, include: snapshotInclude });
      await audit(tx, {
        staffId: staff.id,
        action: before ? (before.status !== status ? `product.${status.toLowerCase()}` : "product.update") : "product.create",
        entity: "Product",
        entityId: product.id,
        before: before ? snapshot(before) : undefined,
        after: snapshot(after),
      });
      return { id: product.id, slug: product.slug, status };
    }, TX);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ProductSaveError("One of these SKUs is already used by another piece. Change it, or leave it blank to number it automatically.");
    }
    throw error;
  }
}

export type AdminProductFilter = { q?: string; line?: string; status?: string; stock?: string; page?: number };
export const PAGE_SIZE = 25;

export async function listProducts(filter: AdminProductFilter) {
  const q = filter.q?.trim().slice(0, 80);
  const where: Prisma.ProductWhereInput = {
    ...(filter.line === "SILVER" || filter.line === "FASHION" ? { line: filter.line } : {}),
    ...(["DRAFT", "LIVE", "SCHEDULED", "ARCHIVED"].includes(filter.status ?? "")
      ? { status: filter.status as "DRAFT" }
      : { status: { not: "ARCHIVED" } }),
    ...(filter.stock === "low" ? { variants: { some: { stock: { lte: LOW_STOCK } } } } : filter.stock === "out" ? { variants: { every: { stock: 0 } } } : {}),
    ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { variants: { some: { sku: { contains: q, mode: "insensitive" } } } }] } : {}),
  };
  const page = Math.max(1, Math.min(filter.page ?? 1, 1000));
  const [total, rows] = await Promise.all([
    db.product.count({ where }),
    db.product.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        category: { select: { name: true } },
        variants: { select: { stock: true, reserved: true, priceMinor: true }, orderBy: { sortOrder: "asc" } },
        media: { select: { key: true, alt: true }, orderBy: { sortOrder: "asc" }, take: 1 },
      },
    }),
  ]);
  return { total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), rows };
}

export function getProductForEdit(id: string) {
  return db.product.findUnique({
    where: { id },
    include: { variants: { orderBy: { sortOrder: "asc" } }, media: { orderBy: { sortOrder: "asc" } }, category: true },
  });
}

export const getCategoriesForEdit = () => db.category.findMany({ orderBy: [{ line: "asc" }, { sortOrder: "asc" }], select: { id: true, line: true, name: true, slug: true } });

export async function latestSilverRate() {
  return db.silverRate.findFirst({ orderBy: { createdAt: "desc" }, include: { setBy: { select: { name: true } } } });
}
