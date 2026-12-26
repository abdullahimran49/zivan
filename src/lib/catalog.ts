import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { Prisma, ProductLine } from "@/generated/prisma/client";
import { BOUGHT_TOGETHER_RULES, boughtTogetherFrom, type PairCount } from "./bought-together";
import { completeLookFrom } from "./complete-look";
import { upsellFrom } from "./upsell";
import { db } from "./db";
import {
  badgeFor,
  materialLine,
  productHref,
  publicName,
  relatedFrom,
  shapeFor,
  visibleRating,
  type CatalogCategory,
  type CatalogProduct,
  type CatalogReview,
  type Line,
} from "./catalog-types";
import { optionName, optionTexts, shownOption } from "./options";
import { productFacts } from "./product-facts";
import { priceBandOf, type MenuCollection } from "./menu";
import { isCollectionSlug, matchesRule, MAX_PIECES, MENU_LIMIT, parseRule, type CollectionRule } from "./collections";
import { GIFT_EDITS, giftEdit, isCollectionEdit, piecesInBand } from "./gifts";
import { buildIndex, PAGE_LIMIT, popularSearches, searchIndex, SUGGEST_LIMIT, type SearchDoc, type SearchSuggestion } from "./search";

/**
 * Storefront catalog reads. Every read is cached ('use cache') and tagged, so pages are served from
 * the cache and an admin edit refreshes them at once: after any write to products, variants, stock,
 * categories, collections or reviews, call `updateTag(CATALOG_TAG)` (Server Action) or
 * `revalidateTag(CATALOG_TAG, "max")` (route handler, cron). The hourly lifetime is only a safety net.
 */
export const CATALOG_TAG = "catalog";

/** Most pieces a collection or gift page lists. */
const MAX_LISTED = MAX_PIECES;

const LINE: Record<Line, ProductLine> = { silver: "SILVER", fashion: "FASHION" };
const fromLine = (line: ProductLine): Line => (line === "SILVER" ? "silver" : "fashion");

/** Only live products are ever shown. Scheduled ones are switched to LIVE by the publishing job. */
const visible = { status: "LIVE" } satisfies Prisma.ProductWhereInput;

const productInclude = {
  category: { select: { slug: true } },
  variants: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
  collections: { select: { collection: { select: { slug: true } } } },
  media: { where: { kind: "IMAGE" }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { key: true, alt: true, isWorn: true, width: true, height: true } },
} satisfies Prisma.ProductInclude;

type ProductRow = Prisma.ProductGetPayload<{ include: typeof productInclude }>;
type RatingRow = { productId: string; _avg: { rating: number | null }; _count: { _all: number } };

async function ratingsFor(productIds: string[]) {
  if (productIds.length === 0) return new Map<string, RatingRow>();
  const rows = await db.review.groupBy({
    by: ["productId"],
    where: { productId: { in: productIds }, status: "PUBLISHED" },
    _avg: { rating: true },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.productId, r]));
}

function toCatalogProduct(row: ProductRow, rating?: RatingRow): CatalogProduct {
  const variants = row.variants.map((v) => ({
    id: v.id,
    sku: v.sku,
    label: v.size,
    stock: Math.max(0, v.stock - v.reserved),
    priceMinor: v.priceMinor,
    compareAtMinor: v.compareAtMinor,
    weightMg: v.weightMg,
    isDefault: v.isDefault,
  }));
  // Sizes can cost different amounts (silver priced by weight does): the price shown is then where they start.
  const { option: main, from } = shownOption(variants);
  const stock = variants.reduce((total, v) => total + v.stock, 0);
  // A collection deleted while this is read can come back as null (Prisma loads the link and the
  // collection in separate queries): skip it rather than fail the page.
  const collections = new Set(row.collections.flatMap((c) => ((c.collection as { slug: string } | null)?.slug ? [c.collection.slug] : [])));
  const texts = optionTexts(row.variants);
  const options = variants.flatMap((v, i) => (texts[i] ? [{ id: v.id, label: texts[i].short, full: texts[i].full, stock: v.stock, priceMinor: v.priceMinor }] : []));

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    line: fromLine(row.line),
    category: row.category.slug,
    material: materialLine(row),
    priceMinor: main?.priceMinor ?? 0,
    compareAtMinor: main?.compareAtMinor && main.compareAtMinor > main.priceMinor ? main.compareAtMinor : undefined,
    ...(from ? { priceFrom: true as const } : {}),
    badge: badgeFor({ isNew: collections.has("new-in"), isBestseller: collections.has("bestsellers"), stock }),
    shape: shapeFor(row.category.slug),
    stock,
    variants: variants.map(({ id, sku, label, stock, priceMinor }) => ({ id, sku, label, stock, priceMinor })),
    ...(options.length ? { sizes: options, optionName: optionName(row.variants, row.category.slug === "rings") } : {}),
    weightMg: row.line === "SILVER" ? (main?.weightMg ?? undefined) : undefined,
    description: row.description,
    ...(row.seoTitle?.trim() ? { seoTitle: row.seoTitle.trim() } : {}),
    ...(row.seoDescription?.trim() ? { seoDescription: row.seoDescription.trim() } : {}),
    photos: row.media.map((m) => ({ key: m.key, alt: m.alt || row.name, worn: m.isWorn, width: m.width, height: m.height })),
    video: row.videoKey && row.videoWidth && row.videoHeight ? { key: row.videoKey, alt: row.videoAlt || `${row.name}, video`, width: row.videoWidth, height: row.videoHeight } : undefined,
    ...visibleRating(rating?._avg.rating, rating?._count._all ?? 0),
    newness: (row.publishAt ?? row.createdAt).getTime(),
    facets: {
      metal: row.metal?.trim() || null,
      plating: row.plating?.trim() || null,
      stone: row.stone?.trim() || null,
      nickelFree: row.nickelFree,
      colours: [...new Set(row.variants.flatMap((v) => (v.colour?.trim() ? [v.colour.trim()] : [])))],
    },
  };
}

async function load(where: Prisma.ProductWhereInput, orderBy: Prisma.ProductOrderByWithRelationInput[] = [{ sortOrder: "asc" }]) {
  const rows = await db.product.findMany({ where: { ...where, ...visible }, include: productInclude, orderBy });
  const ratings = await ratingsFor(rows.map((r) => r.id));
  return rows.map((r) => toCatalogProduct(r, ratings.get(r.id)));
}

/** Products in a line, or in one category of it, in merchandised order. */
export async function getProducts(line: Line, category?: string) {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  return load({ line: LINE[line], ...(category ? { category: { slug: category } } : {}) });
}

/** One product with the details only its page shows, only under its own line and category (so old or mistyped links 404). */
export async function getProduct(line: string, category: string, slug: string) {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  const row = await db.product.findFirst({ where: { slug, ...visible }, include: productInclude });
  if (!row || fromLine(row.line) !== line || row.category.slug !== category) return null;
  return { ...toCatalogProduct(row, (await ratingsFor([row.id])).get(row.id)), facts: productFacts(row) };
}

/** A live piece by its slug alone: where a piece moved to another line or category now lives. */
export async function getProductBySlug(slug: string) {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  return (await load({ slug }))[0] ?? null;
}

/**
 * Products in a collection, in its order. A hand-picked collection keeps the order staff set; a rule
 * collection (e.g. "Silver, rings, under Rs 5,000") picks live pieces in merchandised order.
 */
export async function getCollection(slug: string, take = 4) {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  const collection = await db.collection.findUnique({ where: { slug }, select: { kind: true, rule: true } });
  if (!collection) return [];
  return (await piecesOf(slug, collection)).slice(0, take);
}

async function piecesOf(slug: string, collection: { kind: string; rule: Prisma.JsonValue }) {
  if (collection.kind === "RULE") {
    const rule = parseRule(collection.rule);
    return rule ? (await liveProducts()).map((l) => l.product).filter((p) => matchesRule(rule, p)).slice(0, MAX_PIECES) : [];
  }
  const links = await db.collectionProduct.findMany({
    where: { collection: { slug }, product: visible },
    orderBy: { sortOrder: "asc" },
    select: { productId: true },
  });
  const ids = links.map((l) => l.productId);
  const products = new Map((await load({ id: { in: ids } })).map((p) => [p.id, p]));
  return ids.map((id) => products.get(id)).filter((p): p is CatalogProduct => Boolean(p));
}

/** A collection's public page: its name, words and live pieces, or null when there is no such collection. */
export async function getCollectionListing(slug: string) {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  if (!isCollectionSlug(slug)) return null;
  const c = await db.collection.findUnique({ where: { slug }, select: { name: true, slug: true, description: true, kind: true, rule: true, line: true } });
  if (!c) return null;
  return { name: c.name, slug: c.slug, description: c.description, line: c.line ? fromLine(c.line) : null, products: await piecesOf(slug, c) };
}

/** Addresses of every collection page, for prerendering. */
export async function getCollectionSlugs() {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  return (await db.collection.findMany({ select: { slug: true }, orderBy: { sortOrder: "asc" } })).map((c) => c.slug);
}


/** Featured collections per line, in the order staff set, leaving out any with nothing live in them. */
export async function getMenuCollections(): Promise<Record<Line, MenuCollection[]>> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  // One query: each featured collection with the lines of its live hand-picked pieces. This runs
  // after every catalog edit, so it stays cheap; rule collections reuse the cached live list.
  const featured = await db.collection.findMany({
    where: { isFeatured: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { name: true, slug: true, kind: true, rule: true, line: true, products: { where: { product: visible }, select: { product: { select: { line: true } } } } },
  });
  const live = featured.some((c) => c.kind === "RULE") ? (await liveProducts()).map((l) => l.product) : [];
  const menu: Record<Line, MenuCollection[]> = { silver: [], fashion: [] };
  for (const c of featured) {
    const rule = c.kind === "RULE" ? parseRule(c.rule) : null;
    const lines = new Set(
      c.kind === "RULE" ? (rule ? live.filter((p) => matchesRule(rule, p)).map((p) => p.line) : []) : c.products.map((p) => fromLine(p.product.line)),
    );
    for (const line of ["silver", "fashion"] as const) {
      if (c.line && fromLine(c.line) !== line) continue;
      // A collection for one line shows there if it has any live piece; one for both lines shows
      // under each line it has pieces from.
      if (!(c.line ? lines.size > 0 : lines.has(line)) || menu[line].length >= MENU_LIMIT) continue;
      const priceMinor = rule ? priceBandOf(rule) : null;
      menu[line].push(priceMinor == null ? { name: c.name, slug: c.slug } : { name: c.name, slug: c.slug, priceMinor });
    }
  }
  return menu;
}

/** Live pieces a rule would pick right now, for the dashboard's preview. */
export async function getRuleMatches(rule: CollectionRule) {
  return (await liveProducts()).map((l) => l.product).filter((p) => matchesRule(rule, p));
}

/** "You may also like": same line, same category first. */
export async function getRelated(product: Pick<CatalogProduct, "slug" | "line" | "category">, count = 4) {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  return relatedFrom(product, await load({ line: LINE[product.line] }), count) as CatalogProduct[];
}

/**
 * A piece in any state (draft, scheduled, hidden), as the shop would show it: the saved version, for
 * the staff preview. Never cached, so the preview always shows the last save. Staff only.
 */
export async function getProductForPreview(id: string) {
  const row = await db.product.findUnique({ where: { id }, include: productInclude });
  if (!row) return null;
  return { product: { ...toCatalogProduct(row, (await ratingsFor([row.id])).get(row.id)), facts: productFacts(row) }, status: row.status as string };
}

/** "Complete the look" for a piece: other categories of its line that wear well with it (src/lib/complete-look.ts). */
export async function getCompleteLook(product: Pick<CatalogProduct, "slug" | "line">) {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  const pool = (await load({ line: LINE[product.line] })) as CatalogProduct[];
  const piece = pool.find((p) => p.slug === product.slug);
  return piece ? completeLookFrom(piece, pool) : [];
}

/**
 * How often pieces were ordered together: one row per pair (`a` < `b`) with the number of orders that
 * held both, from orders not cancelled in the last year. One query for the whole shop, cached; placing
 * an order refreshes the catalog tag, so new pairs show soon after.
 */
async function boughtTogetherPairs(): Promise<PairCount[]> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  const { minOrders, withinDays } = BOUGHT_TOGETHER_RULES;
  return db.$queryRaw<PairCount[]>`
    SELECT x."productId" AS a, y."productId" AS b, COUNT(DISTINCT x."orderId")::int AS orders
    FROM "OrderItem" x
    JOIN "OrderItem" y ON y."orderId" = x."orderId" AND x."productId" < y."productId"
    JOIN "Order" o ON o.id = x."orderId"
    WHERE o.status <> 'CANCELLED' AND o."createdAt" >= now() - make_interval(days => ${withinDays}::int)
    GROUP BY x."productId", y."productId"
    HAVING COUNT(DISTINCT x."orderId") >= ${minOrders}::int`;
}

/** "Frequently bought together" for a piece: live, in-stock pieces from either line (src/lib/bought-together.ts). */
export async function getBoughtTogether(productId: string) {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  const [pairs, live] = await Promise.all([boughtTogetherPairs(), liveProducts()]);
  return boughtTogetherFrom(productId, pairs, live.map((l) => l.product));
}

/** Categories of a line, in menu order. */
export async function getCategories(line: Line): Promise<CatalogCategory[]> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  const rows = await db.category.findMany({ where: { line: LINE[line] }, orderBy: { sortOrder: "asc" } });
  return rows.map((c) => ({ name: c.name, slug: c.slug, description: c.description, shape: shapeFor(c.slug) }));
}

export async function getCategory(line: Line, slug: string) {
  return (await getCategories(line)).find((c) => c.slug === slug) ?? null;
}

/** Published reviews to show at once on a product page; the rest open with "More reviews". */
export const REVIEWS_SHOWN = 6;
/**
 * The most a product page lists (newest first). Every review counts towards the average and the
 * star breakdown; listing them all made pieces with many reviews slow to show on phones.
 */
export const REVIEWS_MAX = 20;

/**
 * Published reviews for a product, newest first, with the reviewer's first name and initial, city, and
 * whether it is order-verified; plus how many of each star rating, for the breakdown.
 */
/** The shop shows its overall rating only once there is a fair number of published reviews behind it. */
export const STORE_RATING_MIN = 20;

/**
 * Every published review across the shop: average (one decimal) and count, or null below
 * STORE_RATING_MIN. Shown on pieces too new to have stars of their own, always worded as the
 * shop's rating, and never put in a product's structured data (that must be the piece's own).
 */
export async function getStoreRating(): Promise<{ rating: number; count: number } | null> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  const { _avg, _count } = await db.review.aggregate({ where: { status: "PUBLISHED" }, _avg: { rating: true }, _count: { _all: true } });
  if (_count._all < STORE_RATING_MIN || _avg.rating == null) return null;
  return { rating: Math.round(_avg.rating * 10) / 10, count: _count._all };
}

export async function getReviews(productId: string): Promise<{ reviews: CatalogReview[]; stars: number[] }> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  const where = { productId, status: "PUBLISHED" as const };
  const [rows, groups] = await Promise.all([
    db.review.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: REVIEWS_MAX,
      select: {
        id: true,
        rating: true,
        title: true,
        body: true,
        photoKeys: true,
        reply: true,
        createdAt: true,
        orderId: true,
        customer: { select: { name: true, addresses: { where: { isDefault: true }, select: { city: true }, take: 1 } } },
      },
    }),
    db.review.groupBy({ by: ["rating"], where, _count: { _all: true } }),
  ]);
  const reviews = rows.map((r) => ({
    id: r.id,
    rating: r.rating,
    title: r.title ?? undefined,
    body: r.body,
    photos: r.photoKeys,
    reply: r.reply ?? undefined,
    date: r.createdAt.toISOString(),
    author: publicName(r.customer?.name),
    city: r.customer?.addresses[0]?.city,
    verified: r.orderId !== null,
  }));
  // stars[0] is how many 1-star reviews, stars[4] how many 5-star.
  const stars = [1, 2, 3, 4, 5].map((n) => groups.find((g) => g.rating === n)?._count._all ?? 0);
  return { reviews, stars };
}

/** Every live product's URL parts, for prerendering product pages at build time. */
export async function getProductParams() {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  const rows = await db.product.findMany({ where: visible, select: { line: true, slug: true, category: { select: { slug: true } } } });
  return rows.map((r) => ({ line: fromLine(r.line), category: r.category.slug, slug: r.slug }));
}

/** Every live piece, in merchandised order: what search ranks. */
async function liveProducts() {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  const [products, cats] = await Promise.all([load({}), db.category.findMany({ select: { line: true, slug: true, name: true } })]);
  const categoryName = new Map(cats.map((c) => [`${fromLine(c.line)}/${c.slug}`, c.name]));
  return products.map((p) => ({ product: p, categoryName: categoryName.get(`${p.line}/${p.category}`) ?? p.category }));
}

function searchDoc({ product: p, categoryName }: Awaited<ReturnType<typeof liveProducts>>[number], rank: number): SearchDoc {
  const photo = p.photos?.[0];
  return {
    id: p.id,
    slug: p.slug,
    line: p.line,
    category: p.category,
    name: p.name,
    categoryName,
    material: p.material,
    description: p.description,
    priceMinor: p.priceMinor,
    compareAtMinor: p.compareAtMinor,
    priceFrom: p.priceFrom,
    stock: p.stock,
    photo: photo ? { key: photo.key, alt: photo.alt } : undefined,
    rank,
  };
}

/**
 * Search (see `src/lib/search.ts`). Cached per normalised query, so repeated searches and the
 * results-as-you-type list never touch the database; any catalog edit refreshes them.
 */
export async function searchProducts(query: string) {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  const live = await liveProducts();
  const { results, total, corrections } = searchIndex(buildIndex(live.map(searchDoc)), query, { limit: PAGE_LIMIT });
  const byId = new Map(live.map((l) => [l.product.id, l.product]));
  return { products: results.map((d) => byId.get(d.id)!), total, corrections };
}

export async function suggestProducts(query: string): Promise<{ items: SearchSuggestion[]; total: number }> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  const { results, total } = searchIndex(buildIndex((await liveProducts()).map(searchDoc)), query, { limit: SUGGEST_LIMIT, asYouType: true });
  return { items: results.map(({ slug, line, category, name, categoryName, material, priceMinor, compareAtMinor, priceFrom, stock, photo }) => ({ slug, line, category, name, categoryName, material, priceMinor, compareAtMinor, priceFrom, stock, photo })), total };
}

/** Suggested searches that each find at least one live piece. */
export async function getPopularSearches() {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  return popularSearches(buildIndex((await liveProducts()).map(searchDoc)));
}

/**
 * Live pieces by id, in the order asked (the wishlist). Ids of pieces that are hidden, archived or
 * gone are simply left out, so the wishlist can say they are no longer available.
 */
export async function getLiveProductsByIds(ids: string[]): Promise<CatalogProduct[]> {
  const byId = new Map((await liveProducts()).map((l) => [l.product.id, l.product]));
  return ids.map((id) => byId.get(id)).filter((p): p is CatalogProduct => Boolean(p));
}

/** A piece offered under the bag ("Add to your order"): what a one-tap Add needs, and no more. */
export type BagExtra = {
  productId: string;
  variantId: string;
  name: string;
  href: string;
  line: Line;
  shape: CatalogProduct["shape"];
  material: string;
  priceMinor: number;
  compareAtMinor?: number;
  stock: number;
  photo?: { key: string; alt: string };
};

/** "Add to your order" for a bag, by its variant ids (rule in src/lib/upsell.ts). */
export async function getBagExtras(variantIds: string[], toFreeMinor: number): Promise<BagExtra[]> {
  const pool = (await liveProducts()).map((l) => l.product);
  const inBagVariants = new Set(variantIds);
  const inBag = pool.filter((p) => p.variants.some((v) => inBagVariants.has(v.id)));
  return upsellFrom(inBag, pool, toFreeMinor).map((p) => ({
    productId: p.id,
    variantId: p.variants[0].id,
    name: p.name,
    href: productHref(p),
    line: p.line,
    shape: p.shape,
    material: p.material,
    priceMinor: p.priceMinor,
    compareAtMinor: p.compareAtMinor,
    stock: p.variants[0].stock,
    photo: p.photos?.[0] ? { key: p.photos[0].key, alt: p.photos[0].alt } : undefined,
  }));
}

/**
 * The pieces of a gift edit (see `src/lib/gifts.ts`): a curated collection for occasions and
 * recipients, live prices for price bands. Null for an unknown edit.
 */
export async function getGiftPieces(slug: string): Promise<CatalogProduct[] | null> {
  const edit = giftEdit(slug);
  if (!edit) return null;
  if (isCollectionEdit(edit)) return getCollection(edit.slug, MAX_LISTED);
  return piecesInBand(edit, (await liveProducts()).map((l) => l.product));
}

/** How many live pieces each gift edit has, for the hub's tiles (empty edits are not offered). */
export async function getGiftCounts(): Promise<Record<string, number>> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  const entries = await Promise.all(GIFT_EDITS.map(async (e) => [e.slug, (await getGiftPieces(e.slug))?.length ?? 0] as const));
  return Object.fromEntries(entries);
}

/** Every live piece of one category (rings, sets…) from both lines, in merchandised order. */
export async function getCategoryPieces(category: string) {
  return (await liveProducts()).map((l) => l.product).filter((p) => p.category === category);
}

/** Every live set, both lines, in merchandised order. */
export const getSets = () => getCategoryPieces("sets");
