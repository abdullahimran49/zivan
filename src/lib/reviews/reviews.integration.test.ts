import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { OrderStatus } from "@/generated/prisma/client";
import { getReviews } from "@/lib/catalog";
import { db } from "@/lib/db";
import type { Staff } from "@/lib/staff/session";
import { readReview, REVIEW_RULES } from "./rules";
import { listReviews, parseReviewQuery, removeReviewPhoto, replyToReview, ReviewError, reviewablesForShopper, reviewCounts, reviewTarget, setReviewStatus, submitReview } from "./reviews";

/**
 * Reviews against a real Postgres: only delivered pieces from the customer's own order, once each,
 * inside the window; staff publish, hide and reply with a version check and an audit entry; only
 * published reviews reach the shop.
 */

const run = randomBytes(4).toString("hex");
const DAY = 86_400_000;
const made = { products: [] as string[], customers: [] as string[], staff: [] as string[] };
let categoryId: string;
let live: string;
let other: string;
let archived: string;
let manager: Staff;
let uploader: Staff;

const input = (over: Partial<{ rating: number; title: string; body: string }> = {}) => {
  const r = readReview({ rating: 5, title: "", body: "Beautiful piece, fits perfectly.", ...over });
  if (!r.ok) throw new Error("bad test input");
  return r.input;
};

async function staffOf(role: Staff["role"]): Promise<Staff> {
  const s = await db.staffUser.create({ data: { email: `rev-${role.toLowerCase()}-${run}@zivan.test`, name: `Review tester ${role}`, role } });
  made.staff.push(s.id);
  return { id: s.id, email: s.email, name: s.name, role, twoFactorEnabled: true };
}

/** An order for these products, delivered `deliveredDaysAgo` days ago (or in `status`). */
async function order(productIds: string[], { status = "DELIVERED" as OrderStatus, deliveredDaysAgo = 2 } = {}) {
  const phone = `+923${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
  const c = await db.customer.create({ data: { phone, name: `Ayesha ${run} Khan`, addresses: { create: { name: "Ayesha", phone, line1: "House 1", city: "Multan", isDefault: true } } } });
  made.customers.push(c.id);
  const o = await db.order.create({
    data: {
      customerId: c.id,
      status,
      shipName: "Ayesha",
      shipPhone: phone,
      shipLine1: "House 1",
      shipCity: "Multan",
      subtotalMinor: 100_000,
      totalMinor: 100_000,
      items: { create: productIds.map((productId, i) => ({ productId, sku: `RV-${run}-${i}`, name: `Piece ${i}`, line: "SILVER" as const, unitPriceMinor: 50_000, quantity: 1, lineTotalMinor: 50_000 })) },
    },
    include: { items: { orderBy: { id: "asc" } } },
  });
  if (status === "DELIVERED" || status === "CASH_RECEIVED") {
    await db.orderStatusChange.create({ data: { orderId: o.id, from: "IN_TRANSIT", to: "DELIVERED", actor: "system", createdAt: new Date(Date.now() - deliveredDaysAgo * DAY) } });
  }
  return o;
}

beforeAll(async () => {
  [manager, uploader] = await Promise.all([staffOf("MANAGER"), staffOf("UPLOADER")]);
  categoryId = (await db.category.create({ data: { line: "SILVER", slug: `it-rev-${run}`, name: `IT ${run}` } })).id;
  const product = async (key: string, status: "LIVE" | "ARCHIVED" = "LIVE") => {
    const p = await db.product.create({ data: { line: "SILVER", categoryId, name: `Review ${key} ${run}`, slug: `it-rev-${key}-${run}`, status } });
    made.products.push(p.id);
    return p.id;
  };
  [live, other, archived] = [await product("live"), await product("other"), await product("archived", "ARCHIVED")];
});

afterAll(async () => {
  await db.auditLog.deleteMany({ where: { staffId: { in: made.staff } } });
  await db.review.deleteMany({ where: { productId: { in: made.products } } });
  await db.order.deleteMany({ where: { customerId: { in: made.customers } } });
  await db.customer.deleteMany({ where: { id: { in: made.customers } } });
  await db.product.deleteMany({ where: { id: { in: made.products } } });
  await db.category.delete({ where: { id: categoryId } });
  await db.staffUser.deleteMany({ where: { id: { in: made.staff } } });
  await db.$disconnect();
});

describe("what a customer may review", () => {
  it("nothing before delivery", async () => {
    const o = await order([live], { status: "IN_TRANSIT" });
    expect(await reviewablesForShopper(o.id)).toBeNull();
    expect(await submitReview(o.id, o.items[0].id, input(), [])).toEqual({ ok: false, errors: { form: "You can review a piece once it has been delivered." } });
  });

  it("each delivered piece still in the shop, until the window closes", async () => {
    const o = await order([live, archived]);
    const found = await reviewablesForShopper(o.id);
    expect(found?.window.open).toBe(true);
    expect(found?.items.map((i) => i.canReview)).toEqual([true, false]);
    expect(await submitReview(o.id, o.items[1].id, input(), [])).toEqual({ ok: false, errors: { form: "This piece is no longer in the shop, so it cannot be reviewed." } });

    const old = await order([live], { deliveredDaysAgo: REVIEW_RULES.windowDays + 1 });
    expect((await reviewablesForShopper(old.id))?.items[0].canReview).toBe(false);
    expect(await submitReview(old.id, old.items[0].id, input(), [])).toEqual({ ok: false, errors: { form: `Reviews close ${REVIEW_RULES.windowDays} days after delivery.` } });
  });

  it("only pieces from this order", async () => {
    const mine = await order([live]);
    const theirs = await order([live]);
    expect(await submitReview(mine.id, theirs.items[0].id, input(), [])).toEqual({ ok: false, errors: { form: "That piece is not in this order." } });
    expect(await reviewTarget(mine.id, theirs.items[0].id)).toBeNull();
  });

  it("once per piece, even when two submissions race", async () => {
    const o = await order([live]);
    const results = await Promise.all([submitReview(o.id, o.items[0].id, input(), []), submitReview(o.id, o.items[0].id, input({ rating: 1 }), [])]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toEqual({ ok: false, errors: { form: "You have already reviewed this piece. Thank you!" } });
    expect(await db.review.count({ where: { orderId: o.id } })).toBe(1);
    expect((await reviewablesForShopper(o.id))?.items[0]).toMatchObject({ canReview: false, review: { status: "PENDING" } });
  });

  it("is saved waiting, linked to the customer, the order and the piece", async () => {
    const o = await order([live, other]);
    const r = await submitReview(o.id, o.items[1].id, input({ rating: 4, title: "Lovely" }), ["reviews/aaaaaaaaaaaa"]);
    expect(r.ok).toBe(true);
    const row = await db.review.findUniqueOrThrow({ where: { id: (r as { id: string }).id } });
    expect(row).toMatchObject({ productId: other, customerId: o.customerId, orderId: o.id, orderItemId: o.items[1].id, rating: 4, title: "Lovely", status: "PENDING", photoKeys: ["reviews/aaaaaaaaaaaa"] });
  });

  it("up to three photos, held by the database too", async () => {
    const o = await order([live]);
    const four = ["a", "b", "c", "d"].map((c) => `reviews/${c.repeat(12)}`);
    expect(await submitReview(o.id, o.items[0].id, input(), four)).toEqual({ ok: false, errors: { photos: "Add up to 3 photos." } });
    await expect(db.review.create({ data: { productId: live, rating: 5, body: "Direct write", photoKeys: four } })).rejects.toThrow();
    await expect(db.review.create({ data: { productId: live, rating: 6, body: "Direct write" } })).rejects.toThrow();
  });
});

describe("staff moderation", () => {
  async function pending(rating = 5) {
    const o = await order([live]);
    const r = await submitReview(o.id, o.items[0].id, input({ rating, body: `Review ${rating} stars ${run}` }), ["reviews/pppppppppppp", "reviews/qqqqqqqqqqqq"]);
    if (!r.ok) throw new Error("not saved");
    return db.review.findUniqueOrThrow({ where: { id: r.id } });
  }
  const version = async (id: string) => (await db.review.findUniqueOrThrow({ where: { id } })).updatedAt.toISOString();

  it("publishing shows it on the shop; hiding takes it off; each is audited", async () => {
    const r = await pending(3);
    expect((await getReviews(live)).reviews.map((x) => x.id)).not.toContain(r.id);

    expect(await setReviewStatus(manager, r.id, "PUBLISHED", r.updatedAt.toISOString())).toEqual({ publicChanged: true });
    const shop = await getReviews(live);
    const shown = shop.reviews.find((x) => x.id === r.id);
    expect(shown).toMatchObject({ rating: 3, author: "Ayesha K.", city: "Multan", verified: true, photos: ["reviews/pppppppppppp", "reviews/qqqqqqqqqqqq"] });
    expect(shop.stars[2]).toBeGreaterThanOrEqual(1);

    // Publishing again changes nothing public.
    expect(await setReviewStatus(manager, r.id, "PUBLISHED", await version(r.id))).toEqual({ publicChanged: false });
    expect(await setReviewStatus(manager, r.id, "HIDDEN", await version(r.id))).toEqual({ publicChanged: true });
    expect((await getReviews(live)).reviews.map((x) => x.id)).not.toContain(r.id);

    const actions = (await db.auditLog.findMany({ where: { entityId: r.id }, orderBy: { createdAt: "asc" } })).map((a) => a.action);
    expect(actions).toEqual(["review.publish", "review.hide"]);
  });

  it("refuses a stale screen, and roles without the permission", async () => {
    const r = await pending();
    await setReviewStatus(manager, r.id, "PUBLISHED", r.updatedAt.toISOString());
    await expect(setReviewStatus(manager, r.id, "HIDDEN", r.updatedAt.toISOString())).rejects.toThrow("Someone else changed this review");
    await expect(setReviewStatus(uploader, r.id, "HIDDEN", await version(r.id))).rejects.toThrow(ReviewError);
    await expect(replyToReview(uploader, r.id, "Thanks", await version(r.id))).rejects.toThrow("Your role cannot do this.");
    await expect(setReviewStatus(manager, "nosuchreview00000", "HIDDEN", "x")).rejects.toThrow("no longer exists");
  });

  it("replies are tidied, shown on the shop, and can be removed", async () => {
    const r = await pending();
    await setReviewStatus(manager, r.id, "PUBLISHED", r.updatedAt.toISOString());
    await replyToReview(manager, r.id, "  Thank you, Ayesha!  ", await version(r.id));
    expect((await getReviews(live)).reviews.find((x) => x.id === r.id)?.reply).toBe("Thank you, Ayesha!");
    expect((await db.review.findUniqueOrThrow({ where: { id: r.id } })).repliedAt).not.toBeNull();
    await expect(replyToReview(manager, r.id, "x".repeat(REVIEW_RULES.replyMax + 1), await version(r.id))).rejects.toThrow("Keep the reply under");
    await replyToReview(manager, r.id, "   ", await version(r.id));
    expect(await db.review.findUniqueOrThrow({ where: { id: r.id } })).toMatchObject({ reply: null, repliedAt: null });
  });

  it("removes one photo, and only one that is on the review", async () => {
    const r = await pending();
    await expect(removeReviewPhoto(manager, r.id, "reviews/zzzzzzzzzzzz", r.updatedAt.toISOString())).rejects.toThrow("not on this review");
    await removeReviewPhoto(manager, r.id, "reviews/pppppppppppp", r.updatedAt.toISOString());
    expect((await db.review.findUniqueOrThrow({ where: { id: r.id } })).photoKeys).toEqual(["reviews/qqqqqqqqqqqq"]);
  });

  it("lists by queue, stars and photos, with counts", async () => {
    const r = await pending(2);
    const waiting = await listReviews(parseReviewQuery({ rating: "2" }));
    expect(waiting.rows.map((x) => x.id)).toContain(r.id);
    expect(waiting.rows.every((x) => x.status === "PENDING" && x.rating === 2)).toBe(true);
    const published = await listReviews(parseReviewQuery({ queue: "published", rating: "2" }));
    expect(published.rows.map((x) => x.id)).not.toContain(r.id);
    const withPhotos = await listReviews(parseReviewQuery({ queue: "all", photos: "1" }));
    expect(withPhotos.rows.every((x) => x.photoKeys.length > 0)).toBe(true);
    const counts = await reviewCounts();
    expect(counts.all).toBe(counts.waiting + counts.published + counts.hidden);
    expect(parseReviewQuery({ queue: "evil", page: "0", rating: "9", photos: "yes" })).toEqual({ queue: "waiting", page: 1, rating: undefined, photos: false });
  });
});
