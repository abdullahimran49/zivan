import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { defaultHome, HOME_DRAFT_KEY, HOME_PUBLISHED_KEY, mediaKeys, parseHome, type HomeContent } from "@/lib/homepage";
import { audit } from "@/lib/staff/audit";
import type { Staff } from "@/lib/staff/session";
import type { HomeFields } from "./home-input";

/**
 * Admin writes to the home page. Staff save a draft, preview it, then publish it; the shop only ever
 * shows the published copy. Every write takes one lock for the home page, checks the draft is the one
 * the person last saw, writes and records its audit entry in one transaction. Callers (server actions)
 * check the session with requireStaff("content.edit"), then refresh the shop with updateTag(HOME_TAG).
 *
 * A draft's version is its last save time: publishing or discarding names the version that was
 * previewed, so a change someone else saved meanwhile is never published unseen.
 */

export class HomeError extends Error {
  constructor(
    message: string,
    readonly fields: HomeFields = {},
  ) {
    super(message);
  }
}

type Tx = Prisma.TransactionClient;
const TX = { maxWait: 10_000, timeout: 20_000 };
export const NO_DRAFT = "none";
const ENTITY = { entity: "Setting", entityId: "home" } as const;

/** One home page, so one lock: every home write waits for the one before it. */
const lock = (tx: Tx) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('zivan.home'))`;

async function read(tx: Tx | typeof db) {
  const rows = await tx.setting.findMany({ where: { key: { in: [HOME_DRAFT_KEY, HOME_PUBLISHED_KEY] } } });
  const draft = rows.find((r) => r.key === HOME_DRAFT_KEY);
  const published = rows.find((r) => r.key === HOME_PUBLISHED_KEY);
  return {
    // A stored draft that no longer fits the rules is treated as no draft at all.
    draft: draft && draft.value !== null ? parseHome(draft.value) : null,
    // Publishing and discarding keep the row (holding null), so "no draft" after either is a new
    // version: a form opened before them can no longer save.
    version: !draft ? NO_DRAFT : draft.value === null ? `${NO_DRAFT}:${draft.updatedAt.toISOString()}` : draft.updatedAt.toISOString(),
    draftSavedAt: draft && draft.value !== null ? draft.updatedAt : null,
    /** A draft is stored, even one that no longer fits the rules (it can still be discarded). */
    hasDraft: Boolean(draft && draft.value !== null),
    published: (published && parseHome(published.value)) || null,
    publishedAt: published?.updatedAt ?? null,
  };
}

function checkVersion(current: string, expected: string) {
  if (current !== expected) {
    throw new HomeError(
      current.startsWith(NO_DRAFT)
        ? "This draft was published or discarded by someone else. Reload the page to see the home page as it is now."
        : "Someone else saved the draft after you opened it. Reload the page to see their changes, then make yours again.",
    );
  }
}

/** Collections chosen for rows must exist (they can be deleted while a draft waits). */
async function checkRows(tx: Tx, content: HomeContent) {
  const slugs = content.rows.map((r) => r.collection);
  if (slugs.length === 0) return;
  const found = new Set((await tx.collection.findMany({ where: { slug: { in: slugs } }, select: { slug: true } })).map((c) => c.slug));
  const missing = slugs.find((s) => !found.has(s));
  if (missing) throw new HomeError(`The collection "${missing}" no longer exists. Choose another for that row.`, { rows: "Choose collections that exist." });
}

/** Photo and video files the old versions used that neither the new draft nor the published page uses. */
const unused = (before: (HomeContent | null)[], after: (HomeContent | null)[]) => {
  const kept = new Set(after.flatMap(mediaKeys));
  return [...new Set(before.flatMap(mediaKeys))].filter((k) => !kept.has(k));
};

/** What the editor needs: the draft (or the live page to start from), versions and who published last. */
export async function getHomeForEdit() {
  const [state, lastPublish, collections] = await Promise.all([
    read(db),
    db.auditLog.findFirst({ where: { action: "home.publish", ...ENTITY }, orderBy: { createdAt: "desc" }, select: { createdAt: true, staff: { select: { name: true } } } }),
    db.collection.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { slug: true, name: true } }),
  ]);
  const live = state.published ?? defaultHome;
  return { ...state, editing: state.draft ?? live, live, lastPublishedBy: lastPublish?.staff?.name ?? null, collections };
}

/** The saved draft, for the staff preview. Never cached: it is read on every preview. */
export async function readHomeDraft() {
  return (await read(db)).draft;
}

/** The draft and its version from one read, so the preview's Publish button names what it shows. */
export async function readHomeDraftForPreview() {
  const { draft, version } = await read(db);
  return draft ? { draft, version } : null;
}

/** Saves the draft. Returns its new version and photo keys nothing uses any more (to delete). */
export async function saveHomeDraft(staff: Staff, content: HomeContent, expectedVersion: string) {
  return db.$transaction(async (tx) => {
    await lock(tx);
    const state = await read(tx);
    checkVersion(state.version, expectedVersion);
    await checkRows(tx, content);
    const value = content as unknown as Prisma.InputJsonValue;
    const saved = await tx.setting.upsert({ where: { key: HOME_DRAFT_KEY }, create: { key: HOME_DRAFT_KEY, value }, update: { value } });
    await audit(tx, { staffId: staff.id, action: "home.draft.save", ...ENTITY, before: state.draft ?? undefined, after: content });
    return { version: saved.updatedAt.toISOString(), removed: unused([state.draft], [content, state.published]) };
  }, TX);
}

/** Makes the previewed draft the live home page, and clears the draft. */
export async function publishHome(staff: Staff, expectedVersion: string) {
  return db.$transaction(async (tx) => {
    await lock(tx);
    const state = await read(tx);
    if (!state.draft && expectedVersion.startsWith(NO_DRAFT)) throw new HomeError("There is no draft to publish. Save your changes first.");
    checkVersion(state.version, expectedVersion);
    if (!state.draft) throw new HomeError("There is no draft to publish. Save your changes first.");
    await checkRows(tx, state.draft);
    const value = state.draft as unknown as Prisma.InputJsonValue;
    await tx.setting.upsert({ where: { key: HOME_PUBLISHED_KEY }, create: { key: HOME_PUBLISHED_KEY, value }, update: { value } });
    await tx.setting.update({ where: { key: HOME_DRAFT_KEY }, data: { value: Prisma.JsonNull } });
    await audit(tx, { staffId: staff.id, action: "home.publish", ...ENTITY, before: state.published ?? defaultHome, after: state.draft });
    return { removed: unused([state.published], [state.draft]) };
  }, TX);
}

/** Throws the draft away; the live page is unchanged. */
export async function discardHomeDraft(staff: Staff, expectedVersion: string) {
  return db.$transaction(async (tx) => {
    await lock(tx);
    const state = await read(tx);
    if (!state.hasDraft && expectedVersion.startsWith(NO_DRAFT)) throw new HomeError("There is no draft to discard.");
    checkVersion(state.version, expectedVersion);
    if (!state.hasDraft) throw new HomeError("There is no draft to discard.");
    await tx.setting.update({ where: { key: HOME_DRAFT_KEY }, data: { value: Prisma.JsonNull } });
    await audit(tx, { staffId: staff.id, action: "home.draft.discard", ...ENTITY, before: state.draft ?? undefined });
    return { removed: unused([state.draft], [state.published]) };
  }, TX);
}
