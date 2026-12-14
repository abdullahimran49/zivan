import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { EVENT_RETENTION_DAYS } from "./analytics/events";
import { publishedFromColumns, type PageContent, type PlaceholderValues } from "./content/blocks";
import { editablePage } from "./content/default-pages";
import { db } from "./db";
import { EXCHANGE_RULES } from "./exchanges/rules";
import { formatPKR } from "./money";
import { getStoreSettings } from "./settings";
import { daysText, feesSentence } from "./store-settings";

/**
 * Published content pages and journal posts for the shop. Publishing, unpublishing or deleting
 * calls `updateTag(PAGES_TAG)`.
 */
export const PAGES_TAG = "pages";

const published = publishedFromColumns;

/** A content page as the shop shows it: the published version, or its built-in text. */
export async function getContentPage(slug: string): Promise<PageContent | null> {
  "use cache";
  cacheTag(PAGES_TAG);
  cacheLife("days");
  const fallback = editablePage(slug)?.content ?? null;
  if (!fallback) return null;
  const row = await db.page.findUnique({ where: { slug } });
  return (row && !row.isJournal && row.isPublished && published(row)) || fallback;
}

export type JournalSummary = { slug: string; title: string; intro: string; cover: PageContent["cover"]; publishedAt: Date };

/** Published journal posts, newest first. */
export async function getJournalPosts(): Promise<JournalSummary[]> {
  "use cache";
  cacheTag(PAGES_TAG);
  cacheLife("days");
  const rows = await db.page.findMany({ where: { isJournal: true, isPublished: true }, orderBy: { publishedAt: "desc" }, take: 200 });
  return rows.flatMap((row) => {
    const content = published(row);
    return content && row.publishedAt ? [{ slug: row.slug, title: content.title, intro: content.intro, cover: content.cover, publishedAt: row.publishedAt }] : [];
  });
}

/** One published journal post, or null. */
export async function getJournalPost(slug: string): Promise<(PageContent & { publishedAt: Date }) | null> {
  "use cache";
  cacheTag(PAGES_TAG);
  cacheLife("days");
  const row = await db.page.findUnique({ where: { slug } });
  if (!row || !row.isJournal || !row.isPublished || !row.publishedAt) return null;
  const content = published(row);
  return content && { ...content, publishedAt: row.publishedAt };
}

/** The live numbers pages quote through placeholders like {delivery_fee}. */
export async function getPlaceholderValues(): Promise<PlaceholderValues> {
  const settings = await getStoreSettings();
  return {
    delivery_fee: formatPKR(settings.deliveryFeeMinor),
    delivery_fees: feesSentence(settings.delivery),
    delivery_days: daysText(settings.delivery.standardDays),
    free_delivery_over: formatPKR(settings.freeShippingThresholdMinor),
    exchange_days: String(EXCHANGE_RULES.windowDays),
    hold_minutes: String(settings.reservationMinutes),
    visit_days: String(EVENT_RETENTION_DAYS),
  };
}
