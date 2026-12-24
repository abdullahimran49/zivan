import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
import type { PageContent } from "../content/blocks";
import { editablePage } from "../content/default-pages";
import { db } from "../db";
import type { Staff } from "../staff/session";
import {
  createJournalPost,
  deleteJournalPost,
  discardPageDraft,
  getPageForEdit,
  listPagesForAdmin,
  NO_DRAFT,
  publishPage,
  readPageDraft,
  savePageDraft,
  unpublishPage,
} from "./pages";

/**
 * Page and journal writes against a real Postgres. Journal posts made here are deleted; the content
 * page used ("care") is put back exactly as it was, so a developer's own edits survive the run.
 */

const run = randomBytes(4).toString("hex");
const PAGE = "care";
let manager: Staff;
let savedCare: Prisma.PageGetPayload<object> | null = null;
const posts: string[] = [];

const content = (over: Partial<PageContent> = {}): PageContent => ({ title: `IT ${run}`, intro: "", description: "", cover: null, blocks: [{ type: "paragraph", text: "Hello" }], ...over });
const photo = (c: string) => ({ key: `pages/${c.repeat(12)}`, width: 1200, height: 900, alt: "A ring" });
const image = (c: string) => ({ type: "image" as const, photo: photo(c), caption: "" });
const post = async () => {
  const slug = `it-${run}-${randomBytes(2).toString("hex")}`;
  posts.push(slug);
  await createJournalPost(manager, `IT post ${run}`, slug);
  return slug;
};
const version = async (slug: string) => (await getPageForEdit(slug))!.version;
const row = (slug: string) => db.page.findUnique({ where: { slug } });

beforeAll(async () => {
  savedCare = await db.page.findUnique({ where: { slug: PAGE } });
  await db.page.deleteMany({ where: { slug: PAGE } });
  const u = await db.staffUser.create({ data: { email: `it-pages-${run}@zivan.test`, name: "IT Manager", role: "MANAGER", twoFactorEnabled: true } });
  manager = { id: u.id, name: u.name, email: u.email, role: "MANAGER", twoFactorEnabled: true };
});

afterAll(async () => {
  await db.page.deleteMany({ where: { slug: { in: [...posts, PAGE] } } });
  if (savedCare) await db.page.create({ data: savedCare as Prisma.PageCreateInput });
  await db.auditLog.deleteMany({ where: { staffId: manager.id } });
  await db.staffUser.delete({ where: { id: manager.id } });
  await db.$disconnect();
});

describe("content pages", () => {
  it("start from their built-in text, and a first save makes an unpublished draft", async () => {
    const before = await getPageForEdit(PAGE);
    expect(before).toMatchObject({ kind: "page", version: NO_DRAFT, isPublished: false, editing: editablePage(PAGE)!.content });
    const { version: v } = await savePageDraft(manager, PAGE, content(), NO_DRAFT);
    expect(await row(PAGE)).toMatchObject({ isPublished: false, isJournal: false });
    expect((await readPageDraft(PAGE))?.content).toEqual(content());
    await expect(savePageDraft(manager, PAGE, content({ title: "Late" }), NO_DRAFT)).rejects.toThrow(/Someone else saved/);
    await publishPage(manager, PAGE, v);
    expect(await row(PAGE)).toMatchObject({ isPublished: true, title: `IT ${run}`, draft: null, draftSavedAt: null });
  });

  it("go back to the built-in text when unpublished, keeping the edited version", async () => {
    await unpublishPage(manager, PAGE);
    expect(await row(PAGE)).toMatchObject({ isPublished: false, title: `IT ${run}` });
    expect((await listPagesForAdmin()).pages.find((p) => p.slug === PAGE)?.status).toBe("built-in");
    await expect(unpublishPage(manager, PAGE)).rejects.toThrow(/not published/);
  });

  it("cannot have a cover photo or be deleted, and unknown pages are refused", async () => {
    await expect(savePageDraft(manager, PAGE, content({ cover: photo("c") }), await version(PAGE))).rejects.toThrow(/cover photo/);
    await expect(deleteJournalPost(manager, PAGE)).rejects.toThrow(/Only journal posts/);
    await expect(savePageDraft(manager, `nope-${run}`, content(), NO_DRAFT)).rejects.toThrow(/no longer exists/);
    expect(await getPageForEdit(`nope-${run}`)).toBeNull();
  });
});

describe("journal posts", () => {
  it("start as a draft at a free address that is not one of the shop's pages", async () => {
    const slug = await post();
    expect(await getPageForEdit(slug)).toMatchObject({ kind: "journal", isPublished: false, editing: { title: `IT post ${run}`, blocks: [] } });
    await expect(createJournalPost(manager, "Again", slug)).rejects.toThrow(/already uses/);
    await expect(createJournalPost(manager, "Care", "care")).rejects.toMatchObject({ fields: { slug: expect.stringMatching(/shop's own pages/) } });
    await expect(createJournalPost(manager, "", "../x")).rejects.toMatchObject({ fields: { title: expect.any(String), slug: expect.any(String) } });
  });

  it("keep the date they first went out when published again", async () => {
    const slug = await post();
    await publishPage(manager, slug, await version(slug));
    const first = (await row(slug))!.publishedAt;
    // A form opened before the publish can no longer save over it.
    await expect(savePageDraft(manager, slug, content({ title: "Stale" }), NO_DRAFT)).rejects.toThrow(/published or discarded/);
    await savePageDraft(manager, slug, content({ title: "Edited" }), await version(slug));
    await publishPage(manager, slug, await version(slug));
    expect(await row(slug)).toMatchObject({ title: "Edited", publishedAt: first });
  });

  it("never publish a draft that changed after it was previewed", async () => {
    const slug = await post();
    const previewed = await version(slug);
    await savePageDraft(manager, slug, content({ title: "Changed" }), previewed);
    await expect(publishPage(manager, slug, previewed)).rejects.toThrow(/Someone else saved/);
    expect((await row(slug))!.isPublished).toBe(false);
  });

  it("let exactly one of two saves made at once through", async () => {
    const slug = await post();
    const v = await version(slug);
    const results = await Promise.allSettled([savePageDraft(manager, slug, content({ title: "A" }), v), savePageDraft(manager, slug, content({ title: "B" }), v)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("cannot discard the only draft of a post never published; deleting frees every photo", async () => {
    const slug = await post();
    const { version: v } = await savePageDraft(manager, slug, content({ cover: photo("a"), blocks: [image("b")] }), await version(slug));
    await expect(discardPageDraft(manager, slug, v)).rejects.toThrow(/Delete the post instead/);
    await publishPage(manager, slug, v);
    await savePageDraft(manager, slug, content({ cover: photo("a"), blocks: [image("c")] }), await version(slug));
    const { removed } = await deleteJournalPost(manager, slug);
    expect(removed.sort()).toEqual([photo("a").key, photo("b").key, photo("c").key].sort());
    expect(await row(slug)).toBeNull();
    const audit = await db.auditLog.findMany({ where: { staffId: manager.id, action: "page.delete" } });
    expect(audit).toHaveLength(1);
  });

  it("let photo files go only when neither the draft nor the published version uses them", async () => {
    const slug = await post();
    const one = await savePageDraft(manager, slug, content({ blocks: [image("a")] }), await version(slug));
    const two = await savePageDraft(manager, slug, content({ blocks: [image("b")] }), one.version);
    expect(two.removed).toEqual([photo("a").key]);
    await publishPage(manager, slug, two.version);
    const three = await savePageDraft(manager, slug, content({ blocks: [image("c")] }), await version(slug));
    expect(three.removed).toEqual([]); // b is published
    expect((await discardPageDraft(manager, slug, three.version)).removed).toEqual([photo("c").key]);
    const four = await savePageDraft(manager, slug, content({ blocks: [] }), await version(slug));
    expect((await publishPage(manager, slug, four.version)).removed).toEqual([photo("b").key]);
  });

  it("treat a stored draft that no longer fits the rules as one to discard", async () => {
    const slug = await post();
    await publishPage(manager, slug, await version(slug));
    const broken = await db.page.update({ where: { slug }, data: { draft: { blocks: "<script>" }, draftSavedAt: new Date() } });
    const edit = await getPageForEdit(slug);
    expect(edit).toMatchObject({ unreadableDraft: true, editing: { title: `IT post ${run}` } });
    expect(await readPageDraft(slug)).toBeNull();
    await expect(publishPage(manager, slug, broken.draftSavedAt!.toISOString())).rejects.toThrow(/no draft to publish/);
    await discardPageDraft(manager, slug, broken.draftSavedAt!.toISOString());
    expect((await row(slug))!.draftSavedAt).toBeNull();
  });
});
