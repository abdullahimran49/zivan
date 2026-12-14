import { describe, expect, it } from "vitest";
import { DISALLOWED_PATHS, sitemapEntries, STATIC_PATHS } from "./seo";

const day = (d: string) => new Date(`${d}T00:00:00Z`);

describe("sitemapEntries", () => {
  const entries = sitemapEntries("https://zivan.pk/", {
    products: [
      { line: "silver", category: "rings", slug: "halo-band-ring", updatedAt: day("2026-12-01") },
      { line: "fashion", category: "earrings", slug: "zara-hoops", updatedAt: day("2026-12-09") },
    ],
    categories: [
      { line: "silver", slug: "rings" },
      { line: "fashion", slug: "earrings" },
    ],
    collections: ["bridal-silver", "eid"],
    giftEdits: ["eid", "under-5000"],
    journal: [{ slug: "how-to-clean-silver", publishedAt: day("2026-11-20") }],
  });
  const urls = entries.map((e) => e.url);

  it("lists the home page first, without a trailing slash, dated by the newest piece", () => {
    expect(entries[0]).toMatchObject({ url: "https://zivan.pk", priority: 1, lastModified: day("2026-12-09") });
  });

  it("lists every fixed page, category, piece, collection, gift edit and journal post at its clean address", () => {
    expect(urls).toEqual(
      expect.arrayContaining([
        "https://zivan.pk/silver",
        "https://zivan.pk/silver/rings",
        "https://zivan.pk/silver/rings/halo-band-ring",
        "https://zivan.pk/fashion/earrings/zara-hoops",
        "https://zivan.pk/collections/bridal-silver",
        "https://zivan.pk/gifts/under-5000",
        "https://zivan.pk/journal/how-to-clean-silver",
      ]),
    );
    expect(urls).toHaveLength(STATIC_PATHS.length + 2 + 2 + 2 + 2 + 1);
    expect(entries.find((e) => e.url.endsWith("/zara-hoops"))?.lastModified).toEqual(day("2026-12-09"));
  });

  it("never lists a page twice, or a private one", () => {
    expect(new Set(urls).size).toBe(urls.length);
    for (const path of DISALLOWED_PATHS) expect(urls.some((u) => new URL(u).pathname.startsWith(path))).toBe(false);
  });
});
