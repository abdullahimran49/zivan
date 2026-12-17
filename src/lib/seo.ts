import type { MetadataRoute } from "next";
import { lines, productHref, type Line } from "./catalog-types";

/**
 * What the shop tells search engines (plan v2, "SEO": sitemap, clean URLs, canonical addresses).
 * Pure, so it is unit-tested: app/sitemap.ts reads the data, app/robots.ts applies the rules, and
 * every absolute link (canonicals, structured data, emails) is built from `siteUrl`.
 */

type Env = Record<string, string | undefined>;

/**
 * The shop's public address, without a trailing slash: NEXT_PUBLIC_SITE_URL, else Vercel's production
 * domain. Canonical links, the sitemap, structured data and emails all point here, even from a preview
 * deployment, so search engines and customers only ever see one shop.
 */
export function siteUrl(env: Env = process.env) {
  const raw = env.NEXT_PUBLIC_SITE_URL ?? (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");
  return raw.replace(/\/+$/, "");
}

/** An absolute address on the shop, from a path like "/silver/rings". */
export const absoluteUrl = (path: string, env?: Env) => new URL(path, `${siteUrl(env)}/`).toString();

/**
 * Only the production deployment is open to search engines. Preview and staging deployments (and
 * local development) keep every crawler out and mark every page noindex, so the shop never appears
 * twice in results. SITE_NOINDEX=1 keeps production closed too, while the shop is a demo with sample pieces.
 */
export const isIndexable = (env: Env = process.env) => env.VERCEL_ENV === "production" && env.SITE_NOINDEX !== "1";

/** The shop's fixed pages, most important first. */
export const STATIC_PATHS = ["/", "/silver", "/fashion", "/new", "/rings", "/necklaces", "/earrings", "/bracelets", "/anklets", "/sets", "/gifts", "/journal", "/about", "/size-guide", "/care", "/shipping", "/returns", "/faq", "/contact", "/privacy", "/terms"] as const;

/** Paths crawlers are asked to leave alone: private, per-shopper or not meant to be found by search. */
export const DISALLOWED_PATHS = ["/admin", "/api/", "/account", "/bag", "/checkout", "/order/", "/preview/", "/track", "/wishlist", "/search", "/media/reviews/"];

/** robots.txt: production lets crawlers in except for private pages and names the sitemap; anywhere else keeps them all out. */
export function robotsFor(indexable: boolean, base: string): MetadataRoute.Robots {
  if (!indexable) return { rules: { userAgent: "*", disallow: "/" } };
  const root = base.replace(/\/+$/, "");
  return { rules: { userAgent: "*", allow: "/", disallow: DISALLOWED_PATHS }, sitemap: `${root}/sitemap.xml`, host: root };
}

export type SitemapData = {
  /** Every live piece. */
  products: { line: Line; category: string; slug: string; updatedAt: Date }[];
  /** Categories in shop order; only those with a live piece are listed. */
  categories: { line: Line; slug: string }[];
  /** Collections with a page of their own at /collections/<slug> (not ones that redirect elsewhere). */
  collections: string[];
  giftEdits: string[];
  journal: { slug: string; publishedAt: Date }[];
};

const priorityOf = (path: string) => (path === "/" ? 1 : path === "/silver" || path === "/fashion" ? 0.9 : 0.5);

/** Every page worth finding in search, each address once, private pages never. */
export function sitemapEntries(base: string, data: SitemapData): MetadataRoute.Sitemap {
  const root = base.replace(/\/+$/, "");
  const url = (path: string) => `${root}${path === "/" ? "" : path}`;
  const newest = data.products.reduce<Date | undefined>((latest, p) => (!latest || p.updatedAt > latest ? p.updatedAt : latest), undefined);
  const stocked = new Set(data.products.map((p) => `${p.line}/${p.category}`));
  const seen = new Set<string>();
  const out: MetadataRoute.Sitemap = [];
  const add = (path: string, entry: Omit<MetadataRoute.Sitemap[number], "url">) => {
    if (seen.has(path) || DISALLOWED_PATHS.some((d) => path === d || path.startsWith(d.endsWith("/") ? d : `${d}/`))) return;
    seen.add(path);
    out.push({ url: url(path), ...entry });
  };

  for (const path of STATIC_PATHS) add(path, { changeFrequency: path === "/" || path === "/new" ? "daily" : "weekly", priority: priorityOf(path), ...(path === "/" && newest ? { lastModified: newest } : {}) });
  for (const c of data.categories) if (stocked.has(`${c.line}/${c.slug}`)) add(`${lines[c.line].href}/${c.slug}`, { changeFrequency: "daily", priority: 0.8 });
  for (const p of data.products) add(productHref(p), { lastModified: p.updatedAt, changeFrequency: "weekly", priority: 0.7 });
  for (const slug of data.collections) add(`/collections/${slug}`, { changeFrequency: "weekly", priority: 0.6 });
  for (const slug of data.giftEdits) add(`/gifts/${slug}`, { changeFrequency: "weekly", priority: 0.5 });
  for (const j of data.journal) add(`/journal/${j.slug}`, { lastModified: j.publishedAt, changeFrequency: "monthly", priority: 0.4 });
  return out;
}
