import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/admin/daily-summary";
import { DISALLOWED_PATHS } from "@/lib/seo";

/** /robots.txt: the shop is open to crawlers, its private pages are not, and the sitemap is named. */
export default function robots(): MetadataRoute.Robots {
  const base = siteUrl().replace(/\/+$/, "");
  return {
    rules: { userAgent: "*", allow: "/", disallow: DISALLOWED_PATHS },
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
