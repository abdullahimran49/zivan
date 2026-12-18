import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { isJournalSlug, pagePhotoKeys, parsePageContent, publishedFromColumns, type PageContent } from "@/lib/content/blocks";
import { editablePage, EDITABLE_PAGES, RESERVED_SLUGS } from "@/lib/content/default-pages";
import { db } from "@/lib/db";
import { audit } from "@/lib/staff/audit";
import type { Staff } from "@/lib/staff/session";

/**
 * Admin writes to content pages and journal posts. Staff save a draft, preview it, then publish it;
 * the shop only shows published versions. Every write takes a lock for that page, checks the draft is
 * the one the person last saw, writes and records its audit entry in one transaction. Callers (server
 * actions) check requireStaff("content.edit"), then refresh the shop with updateTag(PAGES_TAG).
 *
 * A content page (about, shipping...) has no row until it is first saved; until a version is
 * published the shop shows its built-in text.
 */

export class PageError extends Error {
  constructor(
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

type Tx = Prisma.TransactionClient;
type Row = Prisma.PageGetPayload<object>;
const TX = { maxWait: 10_000, timeout: 20_000 };
export const NO_DRAFT = "none";

const json = (v: unknown) => v as Prisma.InputJsonValue;
const lock = (tx: Tx, slug: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`zivan.page.${slug}`}))`;
/**
 * The draft's save time; with no draft, "none" and when the row last changed, so a form opened before
 * someone published or discarded cannot save afterwards. "none" alone: a page never saved.
 */
const versionOf = (row: Row | null) => row?.draftSavedAt?.toISOString() ?? (row ? `${NO_DRAFT}:${row.updatedAt.toISOString()}` : NO_DRAFT);
const publishedOf = (row: Row | null) => (row?.isPublished ? publishedFromColumns(row) : null);
const draftOf = (row: Row | null) => (row?.draft == null ? null : parsePageContent(row.draft));
const entity = (row: Row) => ({ entity: "Page", entityId: row.id });

/** Photo files the old versions used that neither the new draft nor the published page uses. */
const unused = (before: (PageContent | null)[], after: (PageContent | null)[]) => {
  const kept = new Set(after.flatMap(pagePhotoKeys));
  return [...new Set(before.flatMap(pagePhotoKeys))].filter((k) => !kept.has(k));
};

function checkVersion(row: Row | null, expected: string) {
  const current = versionOf(row);
  if (current === expected) return;
  throw new PageError(
    current.startsWith(NO_DRAFT)
      ? "This draft was published or discarded by someone else. Reload the page to see it as it is now."
      : "Someone else saved this page after you opened it. Reload to see their changes, then make yours again.",
  );
}

/** Locks the page and reads its row (null for a content page never saved). Refuses unknown pages. */
async function load(tx: Tx, slug: string) {
  await lock(tx, slug);
  const row = await tx.page.findUnique({ where: { slug } });
  if (!row && !editablePage(slug)) throw new PageError("This page no longer exists.");
  return row;
}

// ─── Reads ───────────────────────────────────────────────────────────────────

export type PageStatus = "built-in" | "published" | "hidden";

/** The dashboard list: the shop's content pages, then journal posts (newest first). */
export async function listPagesForAdmin() {
  const rows = await db.page.findMany({ orderBy: [{ createdAt: "desc" }] });
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  const pages = EDITABLE_PAGES.map((p) => {
    const row = bySlug.get(p.slug) ?? null;
    return { slug: p.slug, title: publishedOf(row)?.title ?? p.content.title, status: (row?.isPublished ? "published" : "built-in") as PageStatus, hasDraft: Boolean(row?.draftSavedAt) };
  });
  const posts = rows
    .filter((r) => r.isJournal)
    .map((r) => ({
      slug: r.slug,
      title: draftOf(r)?.title ?? publishedOf(r)?.title ?? r.title,
      status: (r.isPublished ? "published" : "hidden") as PageStatus,
      hasDraft: Boolean(r.draftSavedAt),
      publishedAt: r.publishedAt,
    }));
  return { pages, posts };
}

/** What the editor needs for one page or post, or null when there is no such page. */
export async function getPageForEdit(slug: string) {
  const builtIn = editablePage(slug);
  const row = await db.page.findUnique({ where: { slug } });
  if (!row && !builtIn) return null;
  if (row && !builtIn && !row.isJournal) return null;
  const published = publishedOf(row);
  const draft = draftOf(row);
  const live = published ?? builtIn?.content ?? null;
  return {
    slug,
    kind: builtIn ? ("page" as const) : ("journal" as const),
    editing: draft ?? live ?? { title: row?.title ?? slug, intro: "", description: "", cover: null, blocks: [] },
    version: versionOf(row),
    draftSavedAt: row?.draftSavedAt ?? null,
    /** A draft is stored but no longer fits the rules: it can only be discarded. */
    unreadableDraft: Boolean(row?.draftSavedAt) && !draft,
    isPublished: Boolean(row?.isPublished),
    publishedAt: row?.publishedAt ?? null,
  };
}

/** The saved draft, for the staff preview. Never cached. */
export async function readPageDraft(slug: string) {
  const row = await db.page.findUnique({ where: { slug } });
  const draft = draftOf(row);
  // The version comes from the same read, so a Publish button in the preview names what it shows.
  return draft && row ? { content: draft, isJournal: row.isJournal, publishedAt: row.publishedAt, version: versionOf(row) } : null;
}

// ─── Writes ──────────────────────────────────────────────────────────────────

/** Starts a journal post as a draft with its title and address. */
export async function createJournalPost(staff: Staff, title: string, slug: string) {
  const fields: Record<string, string> = {};
  const name = title.trim().replace(/\s+/g, " ");
  if (!name) fields.title = "Give the post a title.";
  else if (name.length > 90) fields.title = "Keep the title under 91 characters.";
  if (!isJournalSlug(slug)) fields.slug = "Use lowercase letters, numbers and single dashes, like how-to-clean-silver.";
  else if (RESERVED_SLUGS.has(slug)) fields.slug = "That address belongs to one of the shop's own pages. Choose another.";
  if (Object.keys(fields).length) throw new PageError("Please check the highlighted fields.", fields);

  const content: PageContent = { title: name, intro: "", description: "", cover: null, blocks: [] };
  try {
    return await db.$transaction(async (tx) => {
      await lock(tx, slug);
      const row = await tx.page.create({
        data: { slug, title: name, blocks: [], isJournal: true, isPublished: false, draft: json(content), draftSavedAt: new Date() },
      });
      await audit(tx, { staffId: staff.id, action: "page.create", ...entity(row), after: { slug, title: name } });
      return row;
    }, TX);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new PageError("Another post already uses that address.", { slug: "Another post already uses that address." });
    }
    throw error;
  }
}

/** Saves the draft. Returns its new version and photo keys nothing uses any more (to delete). */
export async function savePageDraft(staff: Staff, slug: string, content: PageContent, expectedVersion: string) {
  return db.$transaction(async (tx) => {
    const row = await load(tx, slug);
    checkVersion(row, expectedVersion);
    const builtIn = editablePage(slug);
    if (builtIn && content.cover) throw new PageError("Only journal posts have a cover photo.");
    const savedAt = new Date();
    const saved = row
      ? await tx.page.update({ where: { id: row.id }, data: { draft: json(content), draftSavedAt: savedAt } })
      : // A content page's first save: the row starts unpublished, so the shop keeps its built-in text.
        await tx.page.create({ data: { slug, title: builtIn!.content.title, blocks: [], isJournal: false, isPublished: false, draft: json(content), draftSavedAt: savedAt } });
    await audit(tx, { staffId: staff.id, action: "page.draft.save", ...entity(saved), before: draftOf(row) ?? undefined, after: content });
    return { version: savedAt.toISOString(), removed: unused([draftOf(row)], [content, publishedOf(row)]) };
  }, TX);
}

/** Makes the previewed draft the published page, and clears the draft. */
export async function publishPage(staff: Staff, slug: string, expectedVersion: string) {
  return db.$transaction(async (tx) => {
    const row = await load(tx, slug);
    if (!row?.draftSavedAt && expectedVersion.startsWith(NO_DRAFT)) throw new PageError("There is no draft to publish. Save your changes first.");
    checkVersion(row, expectedVersion);
    const draft = draftOf(row);
    if (!row || !draft) throw new PageError("There is no draft to publish. Save your changes first.");
    const before = publishedOf(row);
    await tx.page.update({
      where: { id: row.id },
      data: {
        title: draft.title,
        intro: draft.intro,
        description: draft.description,
        cover: draft.cover ? json(draft.cover) : Prisma.DbNull,
        blocks: json(draft.blocks),
        isPublished: true,
        // A journal post keeps the date it first went out; a content page shows when it last changed.
        publishedAt: row.isJournal && row.publishedAt ? row.publishedAt : new Date(),
        draft: Prisma.DbNull,
        draftSavedAt: null,
      },
    });
    await audit(tx, { staffId: staff.id, action: "page.publish", ...entity(row), before: before ?? editablePage(slug)?.content ?? undefined, after: draft });
    return { removed: unused([before], [draft]) };
  }, TX);
}

/** Throws the draft away; the published page is unchanged. */
export async function discardPageDraft(staff: Staff, slug: string, expectedVersion: string) {
  return db.$transaction(async (tx) => {
    const row = await load(tx, slug);
    if (!row?.draftSavedAt && expectedVersion.startsWith(NO_DRAFT)) throw new PageError("There is no draft to discard.");
    checkVersion(row, expectedVersion);
    if (!row || !row.draftSavedAt) throw new PageError("There is no draft to discard.");
    if (row.isJournal && !row.isPublished && !row.publishedAt) {
      throw new PageError("This post has never been published, so its draft is all there is. Delete the post instead.");
    }
    await tx.page.update({ where: { id: row.id }, data: { draft: Prisma.DbNull, draftSavedAt: null } });
    await audit(tx, { staffId: staff.id, action: "page.draft.discard", ...entity(row), before: draftOf(row) ?? undefined });
    return { removed: unused([draftOf(row)], [publishedOf(row)]) };
  }, TX);
}

/**
 * Takes a page off the shop: a journal post disappears, a content page goes back to its built-in
 * text. Its content is kept and can be published again.
 */
export async function unpublishPage(staff: Staff, slug: string) {
  return db.$transaction(async (tx) => {
    const row = await load(tx, slug);
    if (!row?.isPublished) throw new PageError("This page is not published.");
    await tx.page.update({ where: { id: row.id }, data: { isPublished: false } });
    await audit(tx, { staffId: staff.id, action: "page.unpublish", ...entity(row) });
  }, TX);
}

/** Deletes a journal post for good. Content pages cannot be deleted. */
export async function deleteJournalPost(staff: Staff, slug: string) {
  return db.$transaction(async (tx) => {
    const row = await load(tx, slug);
    if (!row || !row.isJournal) throw new PageError("Only journal posts can be deleted.");
    await tx.page.delete({ where: { id: row.id } });
    await audit(tx, { staffId: staff.id, action: "page.delete", ...entity(row), before: { slug, published: publishedOf(row), draft: draftOf(row) } });
    return { removed: unused([draftOf(row), publishedFromColumns(row)], []) };
  }, TX);
}
