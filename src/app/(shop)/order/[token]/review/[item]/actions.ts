"use server";

import { redirect } from "next/navigation";
import { clientKey } from "@/lib/client-key";
import { PhotoError, removePhotoFiles, storeReviewPhoto } from "@/lib/media/photos";
import { verifyOrderToken } from "@/lib/orders";
import { takeLimits } from "@/lib/rate-limit";
import { readReview, REVIEW_RULES, type ReviewErrors } from "@/lib/reviews/rules";
import { submitReview } from "@/lib/reviews/reviews";

export type ReviewFormState = { errors?: ReviewErrors };

// A customer writes a review or two; these stop scripted floods and photo-upload abuse.
const PER_CLIENT = { limit: 10, windowMs: 60 * 60_000 };
const PER_ORDER = { limit: 15, windowMs: 60 * 60_000 };

/** A photo the browser already shrank; anything bigger was not sent by our form. */
const MAX_PHOTO_BYTES = 1.25 * 1024 * 1024;
const ITEM_ID = /^[a-z0-9]{10,40}$/;

/** A customer's review of one piece from their order, from the signed order link. */
export async function submitReviewAction(token: string, itemId: string, form: FormData): Promise<ReviewFormState> {
  const orderId = verifyOrderToken(String(token));
  if (!orderId || !ITEM_ID.test(String(itemId))) return { errors: { form: "This link is not valid. Open your order again from Track order." } };
  // Bots fill every field; people never see this one.
  if (String(form.get("website") ?? "")) return { errors: { form: "Something went wrong. Please try again." } };

  const read = readReview({ rating: form.get("rating"), title: form.get("title"), body: form.get("body") });
  const files = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  const errors: ReviewErrors = read.ok ? {} : { ...read.errors };
  if (files.length > REVIEW_RULES.maxPhotos) errors.photos = `Add up to ${REVIEW_RULES.maxPhotos} photos.`;
  else if (files.some((f) => f.size > MAX_PHOTO_BYTES)) errors.photos = "One of the photos is too large. Try a different photo.";
  if (!read.ok || Object.keys(errors).length > 0) return { errors };

  const client = (await clientKey()) ?? "anonymous";
  if (!(await takeLimits(["review:client", client, PER_CLIENT], ["review:order", orderId, PER_ORDER]))) return { errors: { form: "Too many tries. Please wait a while, then try again." } };

  const stored: string[] = [];
  try {
    for (const file of files) stored.push((await storeReviewPhoto(file)).key);
  } catch (error) {
    await removePhotoFiles(stored);
    if (error instanceof PhotoError) return { errors: { photos: error.message } };
    throw error;
  }

  let result;
  try {
    result = await submitReview(orderId, itemId, read.input, stored);
  } catch (error) {
    await removePhotoFiles(stored);
    throw error;
  }
  if (!result.ok) {
    await removePhotoFiles(stored);
    return { errors: result.errors };
  }
  redirect(`/order/${encodeURIComponent(token)}?reviewed=1#reviews`);
}
