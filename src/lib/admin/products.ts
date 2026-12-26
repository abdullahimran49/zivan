import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { LOW_STOCK } from "@/lib/catalog-types";
import { db } from "@/lib/db";
import { silverPrice } from "@/lib/money";
import { audit } from "@/lib/staff/audit";
import { can } from "@/lib/staff/roles";
import type { Staff } from "@/lib/staff/session";
import { canBulk, endMarkdownVariant, markdownVariant, parseQuickEdit, type BulkOutcome, type BulkRequest } from "./bulk-edit";
import { addPiecesIn, CollectionError } from "./collections";
import { clampPage } from "./paging";
import { scheduleError } from "./schedule";
import { MAX_STOCK, nextSku, skuPrefix, slugify, type ProductInput } from "./product-input";

/**
 * Admin writes to the catalog. Every change runs in one transaction with its audit entry.
 * Callers (server actions) check the session, then refresh the storefront with updateTag(CATALOG_TAG).
 */

export type Intent = "save" | "publish" | "schedule" | "unpublish" | "archive";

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
  if (!publisher) throw new ProductSaveError("Only an Owner or Manager can publish, schedule, hide or archive pieces.");
  return intent === "publish" ? "LIVE" : intent === "schedule" ? "SCHEDULED" : intent === "unpublish" ? "DRAFT" : "ARCHIVED";
}

/**
 * Saves a piece. `publishAt` is the go-live time for intent "schedule" (Pakistan time, already parsed);
 * a scheduled piece goes live through `publishScheduled`, run by a cron job.
 */
export async function saveProduct(staff: Staff, productId: string | null, input: ProductInput, intent: Intent, updatedAtWas: string | null, publishAt: Date | null = null) {
  try {
    return await db.$transaction((tx) => writeProduct(tx, staff, productId, input, intent, updatedAtWas, publishAt), TX);
  } catch (error) {
    throw skuClash(error);
  }
}

/** A unique-SKU clash from the database, as words a staff member can act on. */
export function skuClash(error: unknown) {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    return new ProductSaveError("One of these SKUs is already used by another piece. Change it, or leave it blank to number it automatically.");
  }
  return error;
}

/**
 * The work of saving a piece, inside a transaction the caller holds: the product editor (one piece)
 * and the spreadsheet import (many pieces, all or nothing) share every rule this way.
 */
export async function writeProduct(tx: Prisma.TransactionClient, staff: Staff, productId: string | null, input: ProductInput, intent: Intent, updatedAtWas: string | null, publishAt: Date | null = null) {
  const seeCost = can(staff.role, "catalog.cost");
  // Locked first: two saves at once would both pass the check below, and an Uploader's save could put back
  // to draft a piece that went live a moment before.
  if (productId) await tx.$queryRaw`SELECT id FROM "Product" WHERE id = ${productId} FOR UPDATE`;
  const before = productId ? await tx.product.findUnique({ where: { id: productId }, include: snapshotInclude }) : null;
  if (productId && !before) throw new ProductSaveError("This piece no longer exists.");
  if (before && updatedAtWas && before.updatedAt.toISOString() !== updatedAtWas) {
    throw new ProductSaveError("Someone else saved this piece while you were editing. Reload the page to see their changes, then make yours again.");
  }

  const category = await tx.category.findUnique({ where: { id: input.categoryId } });
  if (!category || category.line !== input.line) throw new ProductSaveError("Choose a category from this line.", { categoryId: "Choose a category from this line." });

  const status = nextStatus(staff, before?.status ?? null, intent);
  if ((status === "LIVE" && before?.status !== "LIVE") || intent === "schedule") {
    const photos = before?.media ?? [];
    const doing = intent === "schedule" ? "scheduling this piece" : "putting this piece live";
    if (photos.length === 0) throw new ProductSaveError(`Add at least one photo before ${doing}.`);
    if (photos.some((m) => !m.alt.trim())) throw new ProductSaveError(`Describe every photo (alt text) before ${doing}.`);
  }
  if (intent === "schedule") {
    if (before?.status === "LIVE") throw new ProductSaveError("This piece is already live. Hide it first if it should go live again later.");
    const problem = scheduleError(publishAt);
    if (problem) throw new ProductSaveError(problem, { publishAt: problem });
  }
  // Go-live time: set when scheduled; "now" when a scheduled piece is put live early (it orders "New in");
  // cleared when a piece is hidden or archived. Otherwise unchanged.
  const goLive =
    intent === "schedule" ? { publishAt } : status === "LIVE" && before?.status === "SCHEDULED" ? { publishAt: new Date() } : status === "DRAFT" || status === "ARCHIVED" ? { publishAt: null } : {};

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
    ...goLive,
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
  const total = await db.product.count({ where });
  const { page, pages } = clampPage(filter.page ?? 1, total, PAGE_SIZE);
  const rows = await db.product.findMany({
    where,
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    include: {
      category: { select: { name: true } },
      variants: { select: { id: true, sku: true, size: true, colour: true, stock: true, reserved: true, priceMinor: true, compareAtMinor: true }, orderBy: { sortOrder: "asc" } },
      media: { select: { key: true, alt: true }, orderBy: { sortOrder: "asc" }, take: 1 },
    },
  });
  return { total, page, pages, rows };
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

/* ------------------------------------------------- quick edit and bulk actions */

/**
 * Price and stock from the products list. Locks the piece, checks it is the version the list showed,
 * and moves stock by the change made (orders that came in meanwhile are kept). Live pieces need an
 * Owner or Manager, as in the editor.
 */
export async function quickEditProduct(staff: Staff, productId: string, raw: Parameters<typeof parseQuickEdit>[0], updatedAtWas: string) {
  return db.$transaction(async (tx) => {
    const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Product" WHERE "id" = ${productId} FOR UPDATE`;
    if (!locked) throw new ProductSaveError("This piece no longer exists.");
    const before = await tx.product.findUniqueOrThrow({ where: { id: productId }, include: { variants: { orderBy: { sortOrder: "asc" } } } });
    if (before.updatedAt.toISOString() !== updatedAtWas) throw new ProductSaveError("Someone else changed this piece. Reload the list, then try again.");
    if (before.status !== "DRAFT" && !can(staff.role, "catalog.publish")) throw new ProductSaveError("Only an Owner or Manager can change a piece that is live, scheduled or archived.");
    if (!can(staff.role, "catalog.edit")) throw new ProductSaveError("Your role cannot change pieces.");

    const parsed = parseQuickEdit(raw, before.pricingMode === "FIXED");
    if (!parsed.ok) throw new ProductSaveError(parsed.errors.form ?? "Please check the highlighted boxes.", parsed.errors);
    const variants = new Map(before.variants.map((v) => [v.id, v]));
    if (parsed.rows.length !== variants.size || parsed.rows.some((r) => !variants.has(r.variantId))) {
      throw new ProductSaveError("Sizes were added or removed. Reload the list, then try again.");
    }

    const fields: Record<string, string> = {};
    for (const r of parsed.rows) {
      const v = variants.get(r.variantId)!;
      if (r.priceMinor !== null && r.priceMinor !== v.priceMinor) {
        // An old price at or below the new price no longer means anything: it goes.
        await tx.variant.update({ where: { id: v.id }, data: { priceMinor: r.priceMinor, compareAtMinor: v.compareAtMinor && v.compareAtMinor > r.priceMinor ? v.compareAtMinor : null } });
      }
      const delta = r.stock - r.stockWas;
      if (delta !== 0) {
        const moved = await tx.$executeRaw`UPDATE "Variant" SET stock = stock + ${delta}::int WHERE id = ${v.id} AND stock + ${delta}::int >= 0 AND stock + ${delta}::int <= ${MAX_STOCK}::int`;
        if (moved === 0) fields[`${v.id}.stock`] = "Stock changed while you were editing (an order came in). Check it and save again.";
      }
    }
    if (Object.keys(fields).length) throw new ProductSaveError("Some stock changed while you were editing.", fields);

    const product = await tx.product.update({ where: { id: productId }, data: { updatedAt: new Date() }, include: { variants: { orderBy: { sortOrder: "asc" } } } });
    const brief = (vs: typeof before.variants) => vs.map((v) => ({ sku: v.sku, priceMinor: v.priceMinor, compareAtMinor: v.compareAtMinor, stock: v.stock }));
    await audit(tx, { staffId: staff.id, action: "product.quickEdit", entity: "Product", entityId: productId, before: brief(before.variants), after: brief(product.variants) });
    return { updatedAt: product.updatedAt.toISOString(), status: product.status };
  }, TX);
}

/**
 * One bulk action on the pieces ticked, in one transaction, each changed piece with its own audit
 * entry. Pieces the action does not suit are left alone and named, with the reason.
 */
export async function bulkProducts(staff: Staff, request: BulkRequest): Promise<BulkOutcome> {
  if (!canBulk(staff.role, request.action)) throw new ProductSaveError("Your role cannot do this.");
  if (request.action === "addToCollection") return bulkAddToCollection(staff, request);

  return db.$transaction(async (tx) => {
    // Locked in id order, so two bulk actions at once cannot deadlock.
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Product" WHERE "id" IN (${Prisma.join(request.ids)}) ORDER BY "id" FOR UPDATE`;
    const pieces = await tx.product.findMany({
      where: { id: { in: locked.map((l) => l.id) } },
      include: { variants: { orderBy: { sortOrder: "asc" } }, media: { select: { alt: true } } },
      orderBy: { name: "asc" },
    });
    const outcome: BulkOutcome = { changed: [], skipped: [] };
    const skip = (name: string, reason: string) => outcome.skipped.push({ name, reason });
    if (pieces.length < request.ids.length) skip(`${request.ids.length - pieces.length} ${request.ids.length - pieces.length === 1 ? "piece" : "pieces"}`, "no longer exist");

    for (const p of pieces) {
      let status = p.status;
      let prices: { id: string; priceMinor: number; compareAtMinor: number | null }[] = [];
      switch (request.action) {
        case "publish":
          if (p.status === "LIVE") { skip(p.name, "already live"); continue; }
          if (p.status === "ARCHIVED") { skip(p.name, "archived: restore it first"); continue; }
          if (p.media.length === 0) { skip(p.name, "add a photo first"); continue; }
          if (p.media.some((m) => !m.alt.trim())) { skip(p.name, "describe every photo first"); continue; }
          if (p.variants.length === 0) { skip(p.name, "add a size or option first"); continue; }
          status = "LIVE";
          break;
        case "hide":
          if (p.status !== "LIVE" && p.status !== "SCHEDULED") { skip(p.name, "not live"); continue; }
          status = "DRAFT";
          break;
        case "archive":
          if (p.status === "ARCHIVED") { skip(p.name, "already archived"); continue; }
          status = "ARCHIVED";
          break;
        case "restore":
          if (p.status !== "ARCHIVED") { skip(p.name, "not archived"); continue; }
          status = "DRAFT";
          break;
        case "markdown":
        case "endMarkdown": {
          if (p.pricingMode !== "FIXED") { skip(p.name, "priced by the silver rate"); continue; }
          prices = p.variants.flatMap((v) => {
            const next = request.action === "markdown" ? markdownVariant(v, request.percent!) : endMarkdownVariant(v);
            return next && (next.priceMinor !== v.priceMinor || next.compareAtMinor !== v.compareAtMinor) ? [{ id: v.id, ...next }] : [];
          });
          if (prices.length === 0) { skip(p.name, request.action === "markdown" ? "price too low to mark down" : "not marked down"); continue; }
          break;
        }
      }
      for (const v of prices) await tx.variant.update({ where: { id: v.id }, data: { priceMinor: v.priceMinor, compareAtMinor: v.compareAtMinor } });
      const goLive = status === p.status ? {} : status === "LIVE" ? (p.status === "SCHEDULED" ? { publishAt: new Date() } : {}) : { publishAt: null };
      await tx.product.update({ where: { id: p.id }, data: { status, updatedAt: new Date(), ...goLive } });
      await audit(tx, {
        staffId: staff.id,
        action: `product.bulk.${request.action}`,
        entity: "Product",
        entityId: p.id,
        before: { status: p.status, prices: prices.length ? p.variants.map((v) => ({ sku: v.sku, priceMinor: v.priceMinor, compareAtMinor: v.compareAtMinor })) : undefined },
        after: { status, prices: prices.length ? prices.map((v) => ({ id: v.id, priceMinor: v.priceMinor, compareAtMinor: v.compareAtMinor })) : undefined, percent: request.percent },
      });
      outcome.changed.push(p.id);
    }
    return outcome;
  }, TX);
}

async function bulkAddToCollection(staff: Staff, request: BulkRequest): Promise<BulkOutcome> {
  try {
    return await db.$transaction(async (tx) => {
      const pieces = await tx.product.findMany({ where: { id: { in: request.ids } }, select: { id: true, name: true, status: true, collections: { where: { collectionId: request.collectionId }, select: { productId: true } } } });
      const skipped = pieces.flatMap((p) => (p.status === "ARCHIVED" ? [{ name: p.name, reason: "archived" }] : p.collections.length ? [{ name: p.name, reason: "already in it" }] : []));
      if (pieces.length < request.ids.length) skipped.push({ name: `${request.ids.length - pieces.length} ${request.ids.length - pieces.length === 1 ? "piece" : "pieces"}`, reason: "no longer exist" });
      const wanted = pieces.filter((p) => p.status !== "ARCHIVED" && p.collections.length === 0).map((p) => p.id);
      if (wanted.length === 0) return { changed: [], skipped };
      // The collection's own entry, then one per piece, all in this transaction.
      const added = await addPiecesIn(tx, staff, request.collectionId!, wanted);
      for (const id of added) {
        await audit(tx, { staffId: staff.id, action: "product.bulk.addToCollection", entity: "Product", entityId: id, after: { collectionId: request.collectionId } });
      }
      return { changed: added, skipped };
    }, TX);
  } catch (error) {
    if (error instanceof CollectionError) throw new ProductSaveError(error.message);
    throw error;
  }
}

/** Hand-picked collections pieces can be added to from the products list. */
export const getHandPickedCollections = () =>
  db.collection.findMany({ where: { kind: "MANUAL" }, orderBy: { name: "asc" }, select: { id: true, name: true } });

/**
 * Puts live every scheduled piece whose time has come (run by /api/cron/publish-scheduled). Safe to
 * run twice: a piece only moves while it is still scheduled, and one with no photo stays scheduled.
 * Each piece gets an audit entry with no staff member (the shop did it). Returns the pieces moved.
 */
export async function publishScheduled(now = new Date()) {
  return db.$transaction(async (tx) => {
    const moved = await tx.$queryRaw<{ id: string; name: string; publishAt: Date }[]>`
      UPDATE "Product" p SET status = 'LIVE', "updatedAt" = now()
      WHERE p.status = 'SCHEDULED' AND p."publishAt" <= ${now}
        AND EXISTS (SELECT 1 FROM "Media" m WHERE m."productId" = p.id)
      RETURNING p.id, p.name, p."publishAt"`;
    for (const p of moved) {
      await audit(tx, { staffId: null, action: "product.live", entity: "Product", entityId: p.id, before: { status: "SCHEDULED" }, after: { status: "LIVE", scheduledFor: p.publishAt } });
    }
    return moved;
  }, TX);
}
