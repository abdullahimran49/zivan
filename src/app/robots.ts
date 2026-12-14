import type { MetadataRoute } from "next";
import { isIndexable, robotsFor, siteUrl } from "@/lib/seo";

/** /robots.txt: the production shop is open to crawlers (private pages excepted) and names the sitemap; previews are closed. */
export default function robots(): MetadataRoute.Robots {
  return robotsFor(isIndexable(), siteUrl());
}
