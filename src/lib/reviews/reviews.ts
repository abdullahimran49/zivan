import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { deliveredAt } from "@/lib/exchanges/exchanges";
import { removePhotoFiles } from "@/lib/media/photos";
import { audit } from "@/lib/staff/audit";
import { can } from "@/lib/staff/roles";
import type { Staff } from "@/lib/staff/session";
import { readReply, REVIEW_RULES, reviewWindow, type ReviewErrors, type ReviewInput, type ReviewStatus } from "./rules";

/**
 * Reviews in the database. Customers write them from their signed order link; staff publish, hide or
 * reply. Every staff change locks the row, checks the version the screen showed (two staff can have the
 * same review open) and writes its audit entry in the same transaction.
 */

type Tx = Prisma.TransactionClient;
const TX = { maxWait: 10_000, timeout: 20_000 };
const DELIVERED = ["DELIVERED", "CASH_RECEIVED"] as const;

export class ReviewError extends Error {}

/** What the order page shows under "Review your pieces": each piece, and the review already written for it. */
export async function reviewablesForShopper(orderId: string, now = new Date()) {
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: {
      status: true,
      items: {
        orderBy: { id: "asc" },
        select: {
          id: true,
          name: true,
          variantLabel: true,
          product: { select: { id: true, status: true } },
          review: { select: { id: true, rating: true, status: true } },
        },
      },
    },
  });
  if (!order || !(DELIVERED as readonly string[]).includes(order.status)) return null;
  const window = reviewWindow(await deliveredAt(db, orderId), now);
  // A piece taken out of the shop since cannot be reviewed (there is no page for the review to appear on).
  const items = order.items.map((i) => ({
    id: i.id,
    name: i.name,
    variantLabel: i.variantLabel,
    review: i.review,
    canReview: window.open && !i.review && i.product !== null && i.product.status === "LIVE",
  }));
  return { window, items };
}

/** The one order line a review form is for, or null when it cannot be reviewed now. */
export async function reviewTarget(orderId: string, orderItemId: string, now = new Date()) {
  const found = await reviewablesForShopper(orderId, now);
  const item = found?.items.find((i) => i.id === orderItemId);
  if (!found || !item) return null;
  return { item, window: found.window };
}

export type SubmitResult = { ok: true; id: string } | { ok: false; errors: ReviewErrors };

/**
 * Saves a customer's review as waiting for staff. The order row is locked so two tabs cannot both review
 * the same piece; the unique order line on Review holds even if they somehow did. Photos are stored by
 * the caller first and passed in; on any refusal the caller removes them.
 */
export async function submitReview(orderId: string, orderItemId: string, input: ReviewInput, photoKeys: string[], now = new Date()): Promise<SubmitResult> {
  if (photoKeys.length > REVIEW_RULES.maxPhotos) return { ok: false, errors: { photos: `Add up to ${REVIEW_RULES.maxPhotos} photos.` } };
  try {
    return await db.$transaction(async (tx) => {
      const [order] = await tx.$queryRaw<{ status: string; customerId: string | null }[]>`
        SELECT "status", "customerId" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
      if (!order || !(DELIVERED as readonly string[]).includes(order.status)) return refuse("You can review a piece once it has been delivered.");
      if (!reviewWindow(await deliveredAt(tx, orderId), now).open) return refuse(`Reviews close ${REVIEW_RULES.windowDays} days after delivery.`);
      const item = await tx.orderItem.findFirst({
        where: { id: orderItemId, orderId },
        select: { productId: true, product: { select: { status: true } }, review: { select: { id: true } } },
      });
      if (!item) return refuse("That piece is not in this order.");
      if (item.review) return refuse("You have already reviewed this piece. Thank you!");
      if (!item.productId || item.product?.status !== "LIVE") return refuse("This piece is no longer in the shop, so it cannot be reviewed.");

      const review = await tx.review.create({
        data: { productId: item.productId, customerId: order.customerId, orderId, orderItemId, rating: input.rating, title: input.title, body: input.body, photoKeys },
        select: { id: true },
      });
      return { ok: true as const, id: review.id };
    }, TX);
  } catch (error) {
    // Two submissions raced past the check above: the unique order line refused the second.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return refuse("You have already reviewed this piece. Thank you!");
    throw error;
  }
}

const refuse = (form: string): SubmitResult => ({ ok: false, errors: { form } });

/* ---------------------------------------------------------------- staff */

export const REVIEWS_PAGE_SIZE = 20;
export const REVIEW_QUEUES = ["waiting", "published", "hidden", "all"] as const;
export type ReviewQueue = (typeof REVIEW_QUEUES)[number];
const queueStatus: Record<ReviewQueue, ReviewStatus | undefined> = { waiting: "PENDING", published: "PUBLISHED", hidden: "HIDDEN", all: undefined };

/** Reads the desk's query string strictly: anything unexpected falls back to the default. */
export function parseReviewQuery(raw: Record<string, string | string[] | undefined>) {
  const one = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string) : "");
  const queue = (REVIEW_QUEUES as readonly string[]).includes(one("queue")) ? (one("queue") as ReviewQueue) : "waiting";
  const page = /^[1-9]\d{0,3}$/.test(one("page")) ? Number(one("page")) : 1;
  const rating = /^[1-5]$/.test(one("rating")) ? Number(one("rating")) : undefined;
  const photos = one("photos") === "1";
  return { queue, page, rating, photos };
}
export type ReviewQuery = ReturnType<typeof parseReviewQuery>;

export async function listReviews(query: ReviewQuery) {
  const where: Prisma.ReviewWhereInput = {
    status: queueStatus[query.queue],
    rating: query.rating,
    ...(query.photos ? { NOT: { photoKeys: { isEmpty: true } } } : {}),
  };
  const [total, rows] = await Promise.all([
    db.review.count({ where }),
    db.review.findMany({
      where,
      // Waiting reviews oldest first (first come, first answered); the rest newest first.
      orderBy: [{ createdAt: query.queue === "waiting" ? "asc" : "desc" }, { id: "asc" }],
      skip: (query.page - 1) * REVIEWS_PAGE_SIZE,
      take: REVIEWS_PAGE_SIZE,
      select: {
        id: true,
        rating: true,
        title: true,
        body: true,
        photoKeys: true,
        status: true,
        reply: true,
        repliedAt: true,
        moderatedAt: true,
        createdAt: true,
        updatedAt: true,
        product: { select: { id: true, name: true } },
        customer: { select: { id: true, name: true, erasedAt: true } },
        order: { select: { id: true, number: true } },
      },
    }),
  ]);
  return { rows, total, page: query.page, pages: Math.max(1, Math.ceil(total / REVIEWS_PAGE_SIZE)) };
}

export async function reviewCounts() {
  const groups = await db.review.groupBy({ by: ["status"], _count: { _all: true } });
  const n = (s: ReviewStatus) => groups.find((g) => g.status === s)?._count._all ?? 0;
  return { waiting: n("PENDING"), published: n("PUBLISHED"), hidden: n("HIDDEN"), all: n("PENDING") + n("PUBLISHED") + n("HIDDEN") };
}

type Locked = { id: string; productId: string; status: ReviewStatus; reply: string | null; photoKeys: string[]; updatedAt: Date };

async function lockReview(tx: Tx, id: string, version: string) {
  const [row] = await tx.$queryRaw<Locked[]>`
    SELECT "id", "productId", "status"::text AS "status", "reply", "photoKeys", "updatedAt" FROM "Review" WHERE "id" = ${id} FOR UPDATE`;
  if (!row) throw new ReviewError("This review no longer exists.");
  if (row.updatedAt.toISOString() !== version) throw new ReviewError("Someone else changed this review. Reload to see it, then try again.");
  return row;
}

function requireManage(staff: Staff) {
  if (!can(staff.role, "reviews.manage")) throw new ReviewError("Your role cannot do this.");
}

/** Publishes or hides a review. Returns whether the shop's pages need refreshing (something public changed). */
export async function setReviewStatus(staff: Staff, id: string, status: "PUBLISHED" | "HIDDEN", version: string) {
  requireManage(staff);
  return db.$transaction(async (tx) => {
    const row = await lockReview(tx, id, version);
    if (row.status === status) return { publicChanged: false };
    await tx.review.update({ where: { id }, data: { status, moderatedAt: new Date() } });
    await audit(tx, { staffId: staff.id, action: status === "PUBLISHED" ? "review.publish" : "review.hide", entity: "Review", entityId: id, before: { status: row.status }, after: { status } });
    return { publicChanged: row.status === "PUBLISHED" || status === "PUBLISHED" };
  }, TX);
}

/** Sets or clears the shop's public reply. */
export async function replyToReview(staff: Staff, id: string, raw: string, version: string) {
  requireManage(staff);
  const read = readReply(raw);
  if (!read.ok) throw new ReviewError(read.error);
  return db.$transaction(async (tx) => {
    const row = await lockReview(tx, id, version);
    if (row.reply === read.reply) return { publicChanged: false };
    await tx.review.update({ where: { id }, data: { reply: read.reply, repliedAt: read.reply ? new Date() : null } });
    await audit(tx, { staffId: staff.id, action: "review.reply", entity: "Review", entityId: id, before: { reply: row.reply }, after: { reply: read.reply } });
    return { publicChanged: row.status === "PUBLISHED" };
  }, TX);
}

/** Takes one photo off a review (a face, an address, the wrong piece) and deletes its files. */
export async function removeReviewPhoto(staff: Staff, id: string, key: string, version: string) {
  requireManage(staff);
  const result = await db.$transaction(async (tx) => {
    const row = await lockReview(tx, id, version);
    if (!row.photoKeys.includes(key)) throw new ReviewError("That photo is not on this review.");
    await tx.review.update({ where: { id }, data: { photoKeys: row.photoKeys.filter((k) => k !== key) } });
    await audit(tx, { staffId: staff.id, action: "review.removePhoto", entity: "Review", entityId: id, before: { photos: row.photoKeys.length }, after: { photos: row.photoKeys.length - 1 } });
    return { publicChanged: row.status === "PUBLISHED" };
  }, TX);
  await removePhotoFiles([key]);
  return result;
}
