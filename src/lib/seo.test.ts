import { describe, expect, it } from "vitest";
import { absoluteUrl, DISALLOWED_PATHS, isIndexable, robotsFor, siteUrl, sitemapEntries, STATIC_PATHS } from "./seo";

const day = (d: string) => new Date(`${d}T00:00:00Z`);

describe("site address", () => {
  it("prefers the configured address, then Vercel's production domain, without a trailing slash", () => {
    expect(siteUrl({ NEXT_PUBLIC_SITE_URL: "https://zivan.pk/" })).toBe("https://zivan.pk");
    expect(siteUrl({ VERCEL_PROJECT_PRODUCTION_URL: "zivan.vercel.app" })).toBe("https://zivan.vercel.app");
    expect(siteUrl({})).toBe("http://localhost:3000");
    expect(absoluteUrl("/silver/rings", { NEXT_PUBLIC_SITE_URL: "https://zivan.pk" })).toBe("https://zivan.pk/silver/rings");
  });

  it("opens only the production deployment to search engines", () => {
    expect(isIndexable({ VERCEL_ENV: "production" })).toBe(true);
    expect(isIndexable({ VERCEL_ENV: "preview" })).toBe(false);
    expect(isIndexable({})).toBe(false);
    expect(isIndexable({ VERCEL_ENV: "production", SITE_NOINDEX: "1" })).toBe(false);
  });
});

describe("robots.txt", () => {
  it("keeps every crawler out of previews and local copies", () => {
    expect(robotsFor(false, "https://zivan.pk")).toEqual({ rules: { userAgent: "*", disallow: "/" } });
  });

  it("allows the shop, keeps private pages out and names the sitemap in production", () => {
    const robots = robotsFor(true, "https://zivan.pk/");
    expect(robots).toMatchObject({ sitemap: "https://zivan.pk/sitemap.xml", host: "https://zivan.pk", rules: { allow: "/", disallow: DISALLOWED_PATHS } });
    for (const path of ["/admin", "/checkout", "/order/", "/account", "/api/", "/track", "/media/reviews/"]) expect(DISALLOWED_PATHS).toContain(path);
  });
});

describe("sitemapEntries", () => {
  const entries = sitemapEntries("https://zivan.pk/", {
    products: [
      { line: "silver", category: "rings", slug: "halo-band-ring", updatedAt: day("2026-12-01") },
      { line: "fashion", category: "earrings", slug: "zara-hoops", updatedAt: day("2026-12-09") },
    ],
    categories: [
      { line: "silver", slug: "rings" },
      { line: "silver", slug: "anklets" },
      { line: "fashion", slug: "earrings" },
    ],
    collections: ["bridal-silver"],
    giftEdits: ["eid", "under-rs-5000"],
    journal: [{ slug: "how-to-clean-silver", publishedAt: day("2026-11-20") }],
  });
  const urls = entries.map((e) => e.url);

  it("lists the home page first, without a trailing slash, dated by the newest piece", () => {
    expect(entries[0]).toMatchObject({ url: "https://zivan.pk", priority: 1, lastModified: day("2026-12-09") });
  });

  it("lists every fixed page, stocked category, piece, collection, gift edit and journal post at its clean address", () => {
    expect(urls).toEqual(
      expect.arrayContaining([
        "https://zivan.pk/silver",
        "https://zivan.pk/silver/rings",
        "https://zivan.pk/silver/rings/halo-band-ring",
        "https://zivan.pk/fashion/earrings/zara-hoops",
        "https://zivan.pk/collections/bridal-silver",
        "https://zivan.pk/gifts/under-rs-5000",
        "https://zivan.pk/journal/how-to-clean-silver",
      ]),
    );
    // A category with no live piece is left out (an empty page helps nobody).
    expect(urls).not.toContain("https://zivan.pk/silver/anklets");
    expect(urls).toHaveLength(STATIC_PATHS.length + 2 + 2 + 1 + 2 + 1);
    expect(entries.find((e) => e.url.endsWith("/zara-hoops"))?.lastModified).toEqual(day("2026-12-09"));
  });

  it("never lists a page twice, or a private one", () => {
    expect(new Set(urls).size).toBe(urls.length);
    for (const path of DISALLOWED_PATHS) expect(urls.some((u) => new URL(u).pathname.startsWith(path))).toBe(false);
  });
});
