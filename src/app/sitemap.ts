import type { MetadataRoute } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { CATALOG_TAG } from "@/lib/catalog";
import { db } from "@/lib/db";
import { GIFT_EDITS, giftEdit, isCollectionEdit } from "@/lib/gifts";
import { getJournalPosts, PAGES_TAG } from "@/lib/page-content";
import { siteUrl, sitemapEntries } from "@/lib/seo";

/**
 * /sitemap.xml: every live piece, stocked category, collection, gift edit and journal post. Cached
 * with the catalog and the pages, so publishing a piece or a post refreshes it. Collections that
 * redirect to a page of their own (New in, the gift edits; see src/proxy.ts) are left out, so each
 * list has one address.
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
  const ownPage = (slug: string) => {
    const edit = giftEdit(slug);
    return slug !== "new-in" && !(edit && isCollectionEdit(edit));
  };
  return {
    products: products.map((p) => ({ line: line(p.line), category: p.category.slug, slug: p.slug, updatedAt: p.updatedAt })),
    categories: categories.map((c) => ({ line: line(c.line), slug: c.slug })),
    collections: collections.map((c) => c.slug).filter(ownPage),
    giftEdits: GIFT_EDITS.map((e) => e.slug),
    journal: journal.map((j) => ({ slug: j.slug, publishedAt: j.publishedAt })),
  };
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return sitemapEntries(siteUrl(), await sitemapData());
}
