import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "./db";
import { getCollection } from "./catalog";
import { defaultHome, HOME_PUBLISHED_KEY, HOME_TAG, parseHome, rowHref, type HomeContent } from "./homepage";

/**
 * The published home page content (hero, featured rows, announcement bar), or the built-in default
 * until the client publishes their own. Publishing calls `updateTag(HOME_TAG)`.
 */
export async function getHomeContent(): Promise<HomeContent> {
  "use cache";
  cacheTag(HOME_TAG);
  cacheLife("days");
  const row = await db.setting.findUnique({ where: { key: HOME_PUBLISHED_KEY } });
  return (row && parseHome(row.value)) || defaultHome;
}

/** Each featured row with its first live pieces and its "View all" address. */
export async function homeRows(content: HomeContent) {
  return Promise.all(
    content.rows.map(async (row) => ({ eyebrow: row.eyebrow, title: row.title, href: rowHref(row.collection), items: await getCollection(row.collection) })),
  );
}
