"use server";

import { revalidatePath, updateTag } from "next/cache";
import { CATALOG_TAG } from "@/lib/catalog";
import { removeReviewPhoto, replyToReview, ReviewError, setReviewStatus } from "@/lib/reviews/reviews";
import { requireStaff } from "@/lib/staff/session";

export type ReviewActionResult = { error?: string; done?: string };

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");
/** Ids are cuids; anything else is not ours, so it is never sent to the database. */
const ID = /^[a-z0-9]{10,40}$/;
const PHOTO_KEY = /^reviews\/[a-z0-9]{12}$/;

async function attempt(work: () => Promise<{ publicChanged: boolean; message: string }>): Promise<ReviewActionResult> {
  try {
    const { publicChanged, message } = await work();
    // Published reviews and the star average live in the cached catalog.
    if (publicChanged) updateTag(CATALOG_TAG);
    revalidatePath("/admin/reviews");
    return { done: message };
  } catch (error) {
    if (error instanceof ReviewError) return { error: error.message };
    throw error;
  }
}

export async function setReviewStatusAction(form: FormData): Promise<ReviewActionResult> {
  const staff = await requireStaff("reviews.manage");
  const id = str(form.get("id"));
  const status = str(form.get("status"));
  if (!ID.test(id)) return { error: "This review no longer exists." };
  if (status !== "PUBLISHED" && status !== "HIDDEN") return { error: "Choose publish or hide." };
  return attempt(async () => ({
    ...(await setReviewStatus(staff, id, status, str(form.get("version")))),
    message: status === "PUBLISHED" ? "Published. It shows on the piece's page." : "Hidden from the shop.",
  }));
}

export async function replyToReviewAction(form: FormData): Promise<ReviewActionResult> {
  const staff = await requireStaff("reviews.manage");
  const id = str(form.get("id"));
  if (!ID.test(id)) return { error: "This review no longer exists." };
  const reply = str(form.get("reply")).slice(0, 4000);
  return attempt(async () => ({
    ...(await replyToReview(staff, id, reply, str(form.get("version")))),
    message: reply.trim() ? "Reply saved." : "Reply removed.",
  }));
}

export async function removeReviewPhotoAction(form: FormData): Promise<ReviewActionResult> {
  const staff = await requireStaff("reviews.manage");
  const id = str(form.get("id"));
  const key = str(form.get("key"));
  if (!ID.test(id)) return { error: "This review no longer exists." };
  if (!PHOTO_KEY.test(key)) return { error: "That photo is not on this review." };
  return attempt(async () => ({ ...(await removeReviewPhoto(staff, id, key, str(form.get("version")))), message: "Photo removed." }));
}
