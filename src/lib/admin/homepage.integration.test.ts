import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "../db";
import { defaultHome, HOME_DRAFT_KEY, HOME_PUBLISHED_KEY, type HomeContent } from "../homepage";
import type { Staff } from "../staff/session";
import { discardHomeDraft, getHomeForEdit, NO_DRAFT, publishHome, readHomeDraft, saveHomeDraft } from "./homepage";

/**
 * Home page drafts and publishing against a real Postgres. The home page rows that were there before
 * are put back afterwards, so a developer's own draft or published page survives the run.
 */

const run = randomBytes(4).toString("hex");
let manager: Staff;
let saved: { key: string; value: Prisma.JsonValue }[] = [];

const content = (over: Partial<HomeContent["hero"]> = {}): HomeContent => ({ ...defaultHome, hero: { ...defaultHome.hero, headline: `IT ${run}`, ...over } });
const photo = (name: string) => ({ key: `home/${name.padEnd(12, "0")}`, width: 1200, height: 1500, alt: "Model wearing a pendant" });
const setting = (key: string) => db.setting.findUnique({ where: { key } });
const actions = async () => (await db.auditLog.findMany({ where: { staffId: manager.id }, orderBy: { createdAt: "asc" }, select: { action: true } })).map((a) => a.action);

beforeAll(async () => {
  saved = await db.setting.findMany({ where: { key: { in: [HOME_DRAFT_KEY, HOME_PUBLISHED_KEY] } }, select: { key: true, value: true } });
  const u = await db.staffUser.create({ data: { email: `it-home-${run}@zivan.test`, name: "IT Manager", role: "MANAGER", twoFactorEnabled: true } });
  manager = { id: u.id, name: u.name, email: u.email, role: "MANAGER", twoFactorEnabled: true };
});

beforeEach(async () => {
  await db.setting.deleteMany({ where: { key: { in: [HOME_DRAFT_KEY, HOME_PUBLISHED_KEY] } } });
  await db.auditLog.deleteMany({ where: { staffId: manager.id } });
});

afterAll(async () => {
  await db.setting.deleteMany({ where: { key: { in: [HOME_DRAFT_KEY, HOME_PUBLISHED_KEY] } } });
  for (const s of saved) await db.setting.create({ data: { key: s.key, value: s.value as Prisma.InputJsonValue } });
  await db.auditLog.deleteMany({ where: { staffId: manager.id } });
  await db.staffUser.delete({ where: { id: manager.id } });
  await db.$disconnect();
});

describe("home page drafts", () => {
  it("start from the live page and save as a draft the shop does not show", async () => {
    const before = await getHomeForEdit();
    expect(before).toMatchObject({ version: NO_DRAFT, draft: null, published: null, editing: defaultHome });
    const { version: v } = await saveHomeDraft(manager, content(), NO_DRAFT);
    expect(v).not.toBe(NO_DRAFT);
    expect(await readHomeDraft()).toEqual(content());
    expect(await setting(HOME_PUBLISHED_KEY)).toBeNull();
    expect((await getHomeForEdit()).editing).toEqual(content());
    expect(await actions()).toEqual(["home.draft.save"]);
  });

  it("refuse a save over someone else's newer save", async () => {
    const first = await saveHomeDraft(manager, content({ eyebrow: "First" }), NO_DRAFT);
    await expect(saveHomeDraft(manager, content({ eyebrow: "Second" }), NO_DRAFT)).rejects.toThrow(/Someone else saved/);
    await saveHomeDraft(manager, content({ eyebrow: "Third" }), first.version);
    expect((await readHomeDraft())?.hero.eyebrow).toBe("Third");
  });

  it("let exactly one of two saves made at once through", async () => {
    const results = await Promise.allSettled([saveHomeDraft(manager, content({ eyebrow: "A" }), NO_DRAFT), saveHomeDraft(manager, content({ eyebrow: "B" }), NO_DRAFT)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await actions()).toEqual(["home.draft.save"]);
  });

  it("refuse rows for collections that do not exist", async () => {
    const rows = [{ collection: `it-missing-${run}`, eyebrow: "", title: "Gone" }];
    await expect(saveHomeDraft(manager, { ...content(), rows }, NO_DRAFT)).rejects.toThrow(/no longer exists/);
    expect(await setting(HOME_DRAFT_KEY)).toBeNull();
  });
});

describe("publishing", () => {
  it("makes the previewed draft live and clears the draft, with before and after in the audit log", async () => {
    const { version: v } = await saveHomeDraft(manager, content(), NO_DRAFT);
    await publishHome(manager, v);
    expect((await setting(HOME_PUBLISHED_KEY))?.value).toEqual(content());
    expect((await setting(HOME_DRAFT_KEY))?.value).toBeNull(); // kept, empty, so older forms cannot save
    const entry = await db.auditLog.findFirstOrThrow({ where: { staffId: manager.id, action: "home.publish" } });
    expect(entry).toMatchObject({ entity: "Setting", entityId: "home", before: defaultHome, after: content() });
    expect(await getHomeForEdit()).toMatchObject({ version: expect.stringMatching(/^none:/), editing: content(), lastPublishedBy: "IT Manager" });
    // A form opened before the publish (no draft then) can no longer save.
    await expect(saveHomeDraft(manager, content({ eyebrow: "Stale" }), NO_DRAFT)).rejects.toThrow(/published or discarded/);
  });

  it("never publishes a draft that changed after it was previewed", async () => {
    const previewed = await saveHomeDraft(manager, content({ eyebrow: "Previewed" }), NO_DRAFT);
    await saveHomeDraft(manager, content({ eyebrow: "Changed since" }), previewed.version);
    await expect(publishHome(manager, previewed.version)).rejects.toThrow(/Someone else saved/);
    expect(await setting(HOME_PUBLISHED_KEY)).toBeNull();
  });

  it("needs a draft", async () => {
    await expect(publishHome(manager, NO_DRAFT)).rejects.toThrow(/no draft to publish/);
    await expect(publishHome(manager, "2026-01-01T00:00:00.000Z")).rejects.toThrow(/published or discarded/);
  });

  it("refuses a draft whose collection was deleted while it waited", async () => {
    const c = await db.collection.create({ data: { name: `IT ${run}`, slug: `it-home-${run}` } });
    const { version: v } = await saveHomeDraft(manager, { ...content(), rows: [{ collection: c.slug, eyebrow: "", title: "Soon gone" }] }, NO_DRAFT);
    await db.collection.delete({ where: { id: c.id } });
    await expect(publishHome(manager, v)).rejects.toThrow(/no longer exists/);
  });
});

describe("discarding", () => {
  it("throws the draft away and leaves the live page alone", async () => {
    const first = await saveHomeDraft(manager, content({ eyebrow: "Live" }), NO_DRAFT);
    await publishHome(manager, first.version);
    const draft = await saveHomeDraft(manager, content({ eyebrow: "Draft" }), (await getHomeForEdit()).version);
    await discardHomeDraft(manager, draft.version);
    expect((await setting(HOME_DRAFT_KEY))?.value).toBeNull();
    expect(((await setting(HOME_PUBLISHED_KEY))?.value as HomeContent).hero.eyebrow).toBe("Live");
    await expect(discardHomeDraft(manager, NO_DRAFT)).rejects.toThrow(/no draft to discard/);
  });

  it("can clear a stored draft that no longer fits the rules", async () => {
    const row = await db.setting.create({ data: { key: HOME_DRAFT_KEY, value: { hero: "broken" } } });
    expect(await readHomeDraft()).toBeNull();
    expect((await getHomeForEdit()).editing).toEqual(defaultHome);
    await expect(publishHome(manager, row.updatedAt.toISOString())).rejects.toThrow(/no draft to publish/);
    await discardHomeDraft(manager, row.updatedAt.toISOString());
    expect((await setting(HOME_DRAFT_KEY))?.value).toBeNull();
  });
});

describe("photo files", () => {
  it("are let go only when neither the draft nor the live page uses them", async () => {
    const a = photo("a");
    const b = photo("b");
    const c = photo("c");
    const one = await saveHomeDraft(manager, content({ photo: a }), NO_DRAFT);
    expect(one.removed).toEqual([]);
    const two = await saveHomeDraft(manager, content({ photo: b }), one.version);
    expect(two.removed).toEqual([a.key]); // replaced before it was ever live
    expect((await publishHome(manager, two.version)).removed).toEqual([]);

    const three = await saveHomeDraft(manager, content({ photo: c }), (await getHomeForEdit()).version);
    expect(three.removed).toEqual([]); // b is live
    const four = await saveHomeDraft(manager, content({ photo: b }), three.version);
    expect(four.removed).toEqual([c.key]);
    const five = await saveHomeDraft(manager, content({ photo: c }), four.version);
    expect(five.removed).toEqual([]); // b is still live
    expect((await publishHome(manager, five.version)).removed).toEqual([b.key]);

    const six = await saveHomeDraft(manager, content({ photo: a }), (await getHomeForEdit()).version);
    expect((await discardHomeDraft(manager, six.version)).removed).toEqual([a.key]);
  });
});
