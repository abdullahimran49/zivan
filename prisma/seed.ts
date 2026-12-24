/**
 * Loads the demo catalog into a development, CI or preview database. Safe to run more than once:
 * every row is upserted by its natural key, and seeded reviews are replaced.
 *
 *   npx prisma db seed
 *
 * On any database that is not on this computer it needs SEED_ALLOW_REMOTE set to that database's host
 * name, and refuses one with real pieces, orders or staff (src/lib/seed-guard.ts), so production is
 * never filled with demo data.
 */
import { config } from "dotenv";
import { Prisma, PrismaClient, type ProductLine } from "../src/generated/prisma/client";
import { adapterFor } from "../src/lib/db-adapter";
import { defaultDelivery, parseDelivery } from "../src/lib/store-settings";
import { seedContentsProblem, seedTargetProblem } from "../src/lib/seed-guard";
import { categories, type Line } from "../src/lib/catalog-types";
import {
  bestsellerSlugs,
  categoryDescriptions,
  giftCollections,
  menuCollections,
  materials,
  newInSlugs,
  products,
  ratingsFor,
  sampleReviewers,
  sampleReviewTexts,
} from "../src/lib/catalog-sample";

config({ path: [".env.local", ".env"], quiet: true });

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const wrongTarget = seedTargetProblem(url, process.env.SEED_ALLOW_REMOTE);
if (wrongTarget) throw new Error(wrongTarget);

const db = new PrismaClient({ adapter: adapterFor(url) });

const LINE: Record<Line, ProductLine> = { silver: "SILVER", fashion: "FASHION" };
const DAY = 24 * 60 * 60 * 1000;

async function main() {
  const now = Date.now();

  const [pieces, orders, staff] = await Promise.all([db.product.findMany({ select: { slug: true } }), db.order.count(), db.staffUser.count()]);
  const realShop = seedContentsProblem(url!, { products: pieces.map((p) => p.slug), orders, staff }, products.map((p) => p.slug));
  if (realShop) throw new Error(realShop);
  console.log(`Adding demo data to ${new URL(url!).hostname}.`);

  // Staff owner, so audit logs and the silver rate have someone to point at. No password: sign-in is
  // set up with `npm run staff:owner`.
  const ownerEmail = process.env.STAFF_OWNER_EMAIL ?? "owner@zivan.test";
  await db.staffUser.upsert({
    where: { email: ownerEmail },
    update: {},
    create: { email: ownerEmail, name: "Store owner", role: "OWNER" },
  });

  // Delivery settings with the plan v2 defaults, kept if already set (edited at /admin/settings/delivery).
  // Zones an interrupted end-to-end run added are taken out again.
  // The older separate settings are folded in (as the app reads them) before they are removed below.
  const legacyKeys = ["deliveryFeeMinor", "freeShippingThresholdMinor", "reservationMinutes"];
  const stored = await db.setting.findMany({ where: { key: { in: ["delivery", ...legacyKeys] } } });
  const delivery = stored.find((r) => r.key === "delivery");
  const legacy = Object.fromEntries(stored.filter((r) => r.key !== "delivery").map((r) => [r.key, r.value]));
  const current = delivery || Object.keys(legacy).length ? parseDelivery(delivery?.value, legacy) : defaultDelivery;
  const value = { ...current, zones: current.zones.filter((z) => !z.name.startsWith("E2E")) };
  await db.setting.upsert({ where: { key: "delivery" }, update: { value }, create: { key: "delivery", value } });
  // Older separate settings, and the announcement bar (home page content now, see homepage.ts).
  await db.setting.deleteMany({ where: { key: { in: ["announcement", "deliveryFeeMinor", "freeShippingThresholdMinor", "reservationMinutes"] } } });

  // Categories: the same six for each line.
  const categoryIds = new Map<string, string>();
  for (const line of ["silver", "fashion"] as const) {
    for (const [i, c] of categories.entries()) {
      const row = await db.category.upsert({
        where: { line_slug: { line: LINE[line], slug: c.slug } },
        update: { name: c.name, description: categoryDescriptions[c.slug] ?? "", sortOrder: i },
        create: { line: LINE[line], slug: c.slug, name: c.name, description: categoryDescriptions[c.slug] ?? "", sortOrder: i },
      });
      categoryIds.set(`${line}/${c.slug}`, row.id);
    }
  }

  // Products and their variants.
  const productIds = new Map<string, string>();
  for (const [i, p] of products.entries()) {
    const m = materials[p.material];
    if (!m) throw new Error(`No structured material for "${p.material}" (${p.slug})`);
    const categoryId = categoryIds.get(`${p.line}/${p.category}`);
    if (!categoryId) throw new Error(`Unknown category ${p.line}/${p.category} (${p.slug})`);

    const fields = {
      line: LINE[p.line],
      categoryId,
      name: p.name,
      description: p.description,
      status: "LIVE" as const,
      sortOrder: i,
      metal: m.metal,
      purity: m.purity ?? null,
      plating: m.plating ?? null,
      stone: m.stone ?? null,
      nickelFree: m.nickelFree ?? false,
      inTheBox: "ZIVAN box and pouch",
      dimensions: p.dimensions ?? null,
      careNotes: p.careNotes ?? null,
    };
    const createdAt = new Date(now - p.age * DAY);
    const product = await db.product.upsert({
      where: { slug: p.slug },
      update: { ...fields, createdAt },
      create: { ...fields, slug: p.slug, createdAt },
    });
    productIds.set(p.slug, product.id);

    const code = `ZV-${p.line === "silver" ? "SLV" : "FSH"}-${p.category.slice(0, 3).toUpperCase()}-${String(i + 1).padStart(4, "0")}`;
    const variants = p.sizes
      ? p.sizes.map((s) => ({ sku: `${code}-${s.label}`, size: s.label, stock: s.stock }))
      : [{ sku: code, size: null, stock: p.stock }];

    // Stock is reset below, so drop any checkout holds on it first (holds and `reserved` must agree).
    await db.stockReservation.deleteMany({ where: { variant: { productId: product.id } } });
    for (const [j, v] of variants.entries()) {
      const data = {
        size: v.size,
        priceMinor: p.priceMinor,
        compareAtMinor: p.compareAtMinor ?? null,
        weightMg: p.weightMg ?? null,
        stock: v.stock,
        reserved: 0,
        sortOrder: j,
        isDefault: j === 0,
      };
      await db.variant.upsert({ where: { sku: v.sku }, update: data, create: { ...data, sku: v.sku, productId: product.id } });
    }
    // Drop variants this run no longer defines (only possible in dev, before any orders).
    await db.variant.deleteMany({ where: { productId: product.id, sku: { notIn: variants.map((v) => v.sku) } } });
  }

  // Merchandised collections behind the home page rows.
  const collections = [
    { slug: "new-in", name: "New in", slugs: newInSlugs, featured: false },
    { slug: "bestsellers", name: "Bestsellers", slugs: bestsellerSlugs, featured: false },
    // Gift edits for occasions and recipients (src/lib/gifts.ts); the shop curates these.
    ...giftCollections.map((g) => ({ ...g, featured: false })),
    // Featured in the menus (header Collections column).
    ...menuCollections.map((m) => ({ ...m, slugs: m.slugs ?? [], featured: true })),
  ];
  const fields = (c: (typeof collections)[number]) => {
    const extra = c as { description?: string; line?: "SILVER" | "FASHION"; rule?: object };
    return {
      name: c.name,
      isFeatured: c.featured,
      description: extra.description ?? "",
      line: extra.line ?? null,
      kind: extra.rule ? ("RULE" as const) : ("MANUAL" as const),
      rule: extra.rule ?? Prisma.DbNull,
    };
  };
  // Rate-limit counts (shoppers' and staff sign-in) from earlier runs: every local test comes from one address.
  await db.rateLimit.deleteMany();
  await db.staffRateLimit.deleteMany();
  // Collections an interrupted end-to-end run made and could not delete would crowd the menus.
  // Discounts left by interrupted end-to-end runs (before their collections: a discount keeps its collection).
  await db.discountRedemption.deleteMany({ where: { discount: { name: { startsWith: "E2E" } } } });
  await db.discount.deleteMany({ where: { name: { startsWith: "E2E" } } });
  await db.collection.deleteMany({ where: { slug: { startsWith: "e2e-" } } });
  await db.page.deleteMany({ where: { slug: { startsWith: "e2e-" }, isJournal: true } }); // journal posts left by interrupted end-to-end runs
  for (const [i, c] of collections.entries()) {
    const row = await db.collection.upsert({
      where: { slug: c.slug },
      update: { ...fields(c), sortOrder: i },
      create: { slug: c.slug, ...fields(c), sortOrder: i },
    });
    await db.collectionProduct.deleteMany({ where: { collectionId: row.id } });
    await db.collectionProduct.createMany({
      data: c.slugs.map((slug, sortOrder) => {
        const productId = productIds.get(slug);
        if (!productId) throw new Error(`Collection ${c.slug} lists unknown product ${slug}`);
        return { collectionId: row.id, productId, sortOrder };
      }),
    });
  }

  // Demo shoppers and approved reviews.
  const reviewers: string[] = [];
  for (const [i, r] of sampleReviewers.entries()) {
    const phone = `+9230000000${String(i + 1).padStart(2, "0")}`;
    const customer = await db.customer.upsert({ where: { phone }, update: { name: r.name }, create: { phone, name: r.name } });
    if ((await db.address.count({ where: { customerId: customer.id } })) === 0) {
      await db.address.create({
        data: { customerId: customer.id, name: r.name, phone, line1: "Demo address", city: r.city, isDefault: true },
      });
    }
    reviewers.push(customer.id);
  }
  await db.review.deleteMany({ where: { productId: { in: [...productIds.values()] } } });
  let n = 0;
  for (const p of products) {
    if (!p.rating || !p.reviewCount) continue;
    const productId = productIds.get(p.slug)!;
    await db.review.createMany({
      data: ratingsFor(p.rating, p.reviewCount).map((rating, i) => {
        n += 1;
        return {
          productId,
          customerId: reviewers[n % reviewers.length],
          rating,
          body: sampleReviewTexts[n % sampleReviewTexts.length],
          status: "PUBLISHED",
          createdAt: new Date(now - (i + 1) * 2 * DAY),
        };
      }),
    });
  }

  console.log(`Seeded ${products.length} products, ${categoryIds.size} categories, ${n} reviews.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
