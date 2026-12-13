import type { MetadataRoute } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { siteUrl } from "@/lib/admin/daily-summary";
import { CATALOG_TAG } from "@/lib/catalog";
import { db } from "@/lib/db";
import { GIFT_EDITS } from "@/lib/gifts";
import { getJournalPosts, PAGES_TAG } from "@/lib/page-content";
import { sitemapEntries } from "@/lib/seo";

/**
 * /sitemap.xml: every live piece, category, collection, gift edit and journal post. Cached with the
 * catalog and the pages, so publishing a piece or a post refreshes it.
 */
async function sitemapData() {
  "use cache";
  cacheTag(CATALOG_TAG, PAGES_TAG);
  cacheLife("hours");
  const [products, categories, collections, journal] = await Promise.all([
    db.product.findMany({ where: { status: "LIVE" }, select: { line: true, slug: true, updatedAt: true, category: { select: { slug: true } } }, orderBy: { updatedAt: "desc" } }),
    db.category.findMany({ select: { line: true, slug: true }, orderBy: { sortOrder: "asc" } }),
    db.collection.findMany({ select: { slug: true }, orderBy: { sortOrder: "asc" } }),
    getJournalPosts(),
  ]);
  const line = (l: string) => (l === "SILVER" ? ("silver" as const) : ("fashion" as const));
  return {
    products: products.map((p) => ({ line: line(p.line), category: p.category.slug, slug: p.slug, updatedAt: p.updatedAt })),
    categories: categories.map((c) => ({ line: line(c.line), slug: c.slug })),
    collections: collections.map((c) => c.slug),
    giftEdits: GIFT_EDITS.map((e) => e.slug),
    journal: journal.map((j) => ({ slug: j.slug, publishedAt: j.publishedAt })),
  };
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return sitemapEntries(siteUrl(), await sitemapData());
}
