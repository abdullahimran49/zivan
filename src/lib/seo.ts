import type { MetadataRoute } from "next";
import { lines, productHref, type Line } from "./catalog-types";

/**
 * What the shop lists for search engines (plan v2, "SEO": sitemap, clean URLs). Pure, so it is
 * unit-tested; app/sitemap.ts reads the data and app/robots.ts points crawlers at it. Private pages
 * (orders, account, bag, checkout, the dashboard, previews) are never listed and robots.txt keeps
 * crawlers out of them.
 */

/** The shop's fixed pages, most important first. */
export const STATIC_PATHS = ["/", "/silver", "/fashion", "/new", "/sets", "/gifts", "/journal", "/about", "/size-guide", "/care", "/shipping", "/returns", "/faq", "/contact", "/privacy", "/terms"] as const;

/** Paths crawlers are asked to leave alone: private, per-shopper or not meant to be found by search. */
export const DISALLOWED_PATHS = ["/admin", "/api/", "/account", "/bag", "/checkout", "/order/", "/preview/", "/track", "/wishlist", "/search", "/media/reviews/"];

export type SitemapData = {
  products: { line: Line; category: string; slug: string; updatedAt: Date }[];
  categories: { line: Line; slug: string }[];
  collections: string[];
  giftEdits: string[];
  journal: { slug: string; publishedAt: Date }[];
};

const priorityOf = (path: string) => (path === "/" ? 1 : path === "/silver" || path === "/fashion" ? 0.9 : 0.5);

export function sitemapEntries(base: string, data: SitemapData): MetadataRoute.Sitemap {
  const root = base.replace(/\/+$/, "");
  const url = (path: string) => `${root}${path === "/" ? "" : path}`;
  const newest = data.products.reduce<Date | undefined>((latest, p) => (!latest || p.updatedAt > latest ? p.updatedAt : latest), undefined);
  const seen = new Set<string>();
  const out: MetadataRoute.Sitemap = [];
  const add = (path: string, entry: Omit<MetadataRoute.Sitemap[number], "url">) => {
    if (seen.has(path)) return;
    seen.add(path);
    out.push({ url: url(path), ...entry });
  };

  for (const path of STATIC_PATHS) add(path, { changeFrequency: path === "/" || path === "/new" ? "daily" : "weekly", priority: priorityOf(path), ...(path === "/" && newest ? { lastModified: newest } : {}) });
  for (const c of data.categories) add(`${lines[c.line].href}/${c.slug}`, { changeFrequency: "daily", priority: 0.8 });
  for (const p of data.products) add(productHref(p), { lastModified: p.updatedAt, changeFrequency: "weekly", priority: 0.7 });
  for (const slug of data.collections) add(`/collections/${slug}`, { changeFrequency: "weekly", priority: 0.6 });
  for (const slug of data.giftEdits) add(`/gifts/${slug}`, { changeFrequency: "weekly", priority: 0.5 });
  for (const j of data.journal) add(`/journal/${j.slug}`, { lastModified: j.publishedAt, changeFrequency: "monthly", priority: 0.4 });
  return out;
}
