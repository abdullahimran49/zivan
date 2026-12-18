"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { CATALOG_TAG } from "@/lib/catalog";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { fieldErrors, formToProduct, productSchema } from "@/lib/admin/product-input";
import { parsePkDateTime } from "@/lib/admin/schedule";
import { bulkSummary, parseBulkRequest } from "@/lib/admin/bulk-edit";
import { bulkProducts, ProductSaveError, quickEditProduct, saveProduct, type Intent } from "@/lib/admin/products";
import { PhotoError, removePhotoFiles, storePosterPhoto, storeProductPhoto } from "@/lib/media/photos";
import { confirmUploadedVideo, removeVideoFiles, startVideoUpload, VideoError } from "@/lib/media/videos";
import { isVideoKeyFor } from "@/lib/media/video-rules";
import { StorageUnavailableError } from "@/lib/media/storage";
import { photoWarnings, sharpnessOf, WARNING_TEXT } from "@/lib/media/photo-quality";
import { audit } from "@/lib/staff/audit";
import { can } from "@/lib/staff/roles";
import { requireStaff, type Staff } from "@/lib/staff/session";

export type ProductFormState = { error?: string; fields?: Record<string, string>; saved?: string };

const intents: Record<Intent, string> = {
  save: "Saved.",
  publish: "Saved and live on the shop.",
  schedule: "Saved and scheduled.",
  unpublish: "Saved and hidden from the shop (draft).",
  archive: "Archived. It no longer shows on the shop.",
};

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");

export async function saveProductAction(form: FormData): Promise<ProductFormState> {
  const staff = await requireStaff("catalog.edit");
  const id = str(form.get("id")) || null;
  const intentRaw = str(form.get("intent"));
  const intent: Intent = intentRaw in intents ? (intentRaw as Intent) : "save";
  const parsed = productSchema.safeParse(formToProduct(form));
  if (!parsed.success) return { error: "Please check the highlighted fields.", fields: fieldErrors(parsed.error) };

  let result;
  try {
    result = await saveProduct(staff, id, parsed.data, intent, str(form.get("updatedAt")) || null, intent === "schedule" ? parsePkDateTime(str(form.get("publishAt"))) : null);
  } catch (error) {
    if (error instanceof ProductSaveError) return { error: error.message, fields: error.fields };
    throw error;
  }
  updateTag(CATALOG_TAG);
  if (!id) redirect(`/admin/products/${result.id}?created=1`);
  return { saved: intents[intent] };
}

export type PhotoResult = { error?: string; warnings?: string[] };
const MAX_PHOTOS = 12;

/** The product, if this staff member may change its photos. */
async function photoTarget(staff: Staff, productId: string) {
  const product = await db.product.findUnique({ where: { id: productId }, select: { id: true, status: true, name: true } });
  if (!product) return { error: "This piece no longer exists." } as const;
  if (product.status !== "DRAFT" && !can(staff.role, "catalog.publish")) return { error: "Only an Owner or Manager can change photos on a live piece." } as const;
  return { product } as const;
}

class PhotoDenied extends Error {}
const refused = (error: unknown): PhotoResult => {
  if (error instanceof PhotoDenied) return { error: error.message };
  throw error;
};

/**
 * Locks the piece and checks again, inside the write, that this staff member may change its photos:
 * a piece can be put live between the first check and the write (an upload takes seconds).
 */
async function lockForPhotos(tx: Prisma.TransactionClient, staff: Staff, productId: string) {
  const [row] = await tx.$queryRaw<{ status: string }[]>`SELECT status::text AS status FROM "Product" WHERE id = ${productId} FOR UPDATE`;
  if (!row) throw new PhotoDenied("This piece no longer exists.");
  if (row.status !== "DRAFT" && !can(staff.role, "catalog.publish")) throw new PhotoDenied("Only an Owner or Manager can change photos on a live piece.");
  return row.status;
}

export async function uploadPhotoAction(productId: string, form: FormData): Promise<PhotoResult> {
  const staff = await requireStaff("catalog.edit");
  const target = await photoTarget(staff, productId);
  if ("error" in target) return { error: target.error };
  const file = form.get("photo");
  if (!(file instanceof Blob) || file.size === 0) return { error: "Choose a photo." };
  if (file.size > 4 * 1024 * 1024) return { error: "That photo is too large to upload. Try again; it is made smaller first." };
  const count = await db.media.count({ where: { productId } });
  if (count >= MAX_PHOTOS) return { error: `A piece can have up to ${MAX_PHOTOS} photos.` };

  let stored;
  let sharpness: number | null = null;
  try {
    stored = await storeProductPhoto(productId, file);
    sharpness = await sharpnessOf(Buffer.from(await file.arrayBuffer())).catch(() => null);
  } catch (error) {
    if (error instanceof PhotoError || error instanceof StorageUnavailableError) return { error: error.message };
    throw error;
  }
  const worn = form.get("isWorn") === "on";
  const alt = str(form.get("alt")).trim().slice(0, 200) || `${target.product.name}${worn ? ", worn" : ""}`;
  try {
    await db.$transaction(async (tx) => {
      await lockForPhotos(tx, staff, productId);
      const last = await tx.media.findFirst({ where: { productId }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
      const media = await tx.media.create({
        data: { productId, key: stored.key, width: stored.width, height: stored.height, alt, isWorn: worn, sortOrder: (last?.sortOrder ?? -1) + 1 },
      });
      await audit(tx, { staffId: staff.id, action: "photo.add", entity: "Product", entityId: productId, after: { mediaId: media.id, key: media.key, alt } });
    });
  } catch (error) {
    await stored.remove().catch(() => undefined); // no row, so no orphaned files either
    if (error instanceof PhotoDenied) return { error: error.message };
    throw error;
  }
  updateTag(CATALOG_TAG);
  // Kept, but worth replacing: the shop shows it, yet it may look soft.
  return { warnings: photoWarnings(Math.min(stored.width, stored.height), sharpness).map((w) => WARNING_TEXT[w]) };
}

export async function updatePhotoAction(mediaId: string, alt: string, isWorn: boolean): Promise<PhotoResult> {
  const staff = await requireStaff("catalog.edit");
  const media = await db.media.findUnique({ where: { id: mediaId } });
  if (!media) return { error: "This photo was already removed." };
  const target = await photoTarget(staff, media.productId);
  if ("error" in target) return { error: target.error };
  const text = alt.trim().slice(0, 200);
  if (!text) return { error: "Describe the photo for people who cannot see it." };
  const denied = await db.$transaction(async (tx) => {
    await lockForPhotos(tx, staff, media.productId);
    await tx.media.update({ where: { id: mediaId }, data: { alt: text, isWorn } });
    await audit(tx, { staffId: staff.id, action: "photo.update", entity: "Product", entityId: media.productId, before: { alt: media.alt, isWorn: media.isWorn }, after: { alt: text, isWorn } });
  }).then(() => null, refused);
  if (denied) return denied;
  updateTag(CATALOG_TAG);
  return {};
}

export async function movePhotoAction(mediaId: string, direction: -1 | 1): Promise<PhotoResult> {
  const staff = await requireStaff("catalog.edit");
  const media = await db.media.findUnique({ where: { id: mediaId } });
  if (!media) return { error: "This photo was already removed." };
  const target = await photoTarget(staff, media.productId);
  if ("error" in target) return { error: target.error };
  const denied = await db.$transaction(async (tx) => {
    await lockForPhotos(tx, staff, media.productId);
    const photos = await tx.media.findMany({ where: { productId: media.productId }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true } });
    const ids = photos.map((p) => p.id);
    const from = ids.indexOf(mediaId);
    const to = from + (direction === -1 ? -1 : 1);
    if (from < 0 || to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    for (const [i, id] of ids.entries()) await tx.media.update({ where: { id }, data: { sortOrder: i } });
    await audit(tx, { staffId: staff.id, action: "photo.reorder", entity: "Product", entityId: media.productId, after: { order: ids } });
  }).then(() => null, refused);
  if (denied) return denied;
  updateTag(CATALOG_TAG);
  return {};
}

export async function deletePhotoAction(mediaId: string): Promise<PhotoResult> {
  const staff = await requireStaff("catalog.edit");
  const media = await db.media.findUnique({ where: { id: mediaId } });
  if (!media) return {};
  const target = await photoTarget(staff, media.productId);
  if ("error" in target) return { error: target.error };
  const result = await db.$transaction(async (tx) => {
    // Lock the piece so two removals at once cannot leave a live piece with no photos.
    const status = await lockForPhotos(tx, staff, media.productId);
    const count = await tx.media.count({ where: { productId: media.productId } });
    if ((status === "LIVE" || status === "SCHEDULED") && count <= 1) return { error: `A ${status === "LIVE" ? "live" : "scheduled"} piece needs at least one photo. Add another first, or hide the piece.` };
    await tx.media.delete({ where: { id: mediaId } });
    await audit(tx, { staffId: staff.id, action: "photo.remove", entity: "Product", entityId: media.productId, before: { key: media.key, alt: media.alt } });
    return {};
  }).catch(refused);
  if (result.error) return result;
  await removePhotoFiles([media.key]);
  updateTag(CATALOG_TAG);
  return {};
}

export type VideoStart = { error?: string; key?: string; url?: string };

/** Step 1 of adding a video: where the browser uploads the file (straight to storage, not through us). */
export async function startVideoUploadAction(productId: string, type: string, bytes: number): Promise<VideoStart> {
  const staff = await requireStaff("catalog.edit");
  const target = await photoTarget(staff, productId);
  if ("error" in target) return { error: target.error };
  try {
    return await startVideoUpload(productId, String(type).slice(0, 50), Number(bytes));
  } catch (error) {
    if (error instanceof VideoError || error instanceof StorageUnavailableError) return { error: error.message };
    throw error;
  }
}

/**
 * Step 2: once the file is uploaded, its poster frame (taken in the browser) and description are
 * saved and the piece shows the video. A piece has one video: an earlier one is replaced and its
 * files removed.
 */
export async function saveVideoAction(productId: string, form: FormData): Promise<PhotoResult> {
  const staff = await requireStaff("catalog.edit");
  const target = await photoTarget(staff, productId);
  if ("error" in target) return { error: target.error };
  const key = str(form.get("key"));
  const bytes = Number(str(form.get("bytes")));
  const alt = str(form.get("alt")).trim().slice(0, 200);
  const width = Math.round(Number(str(form.get("width"))));
  const height = Math.round(Number(str(form.get("height"))));
  const poster = form.get("poster");
  if (!isVideoKeyFor(key, productId)) return { error: "That upload is not for this piece. Please try again." };
  if (!alt) return { error: "Describe the video for people who cannot see it." };
  if (!(poster instanceof Blob) || poster.size === 0 || poster.size > 4 * 1024 * 1024) return { error: "The video's first frame could not be read. Please try again." };
  if (!(width > 0 && height > 0 && width <= 8000 && height <= 8000)) return { error: "The video's size could not be read. Please try again." };
  if (!(await confirmUploadedVideo(key, bytes))) return { error: "The video did not finish uploading. Please try again." };
  try {
    await storePosterPhoto(key, poster);
  } catch (error) {
    await removeVideoFiles(key);
    if (error instanceof PhotoError) return { error: "The video is too small. Use one at least 600 pixels on its shorter side." };
    throw error;
  }
  const previous = await db.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<{ videoKey: string | null; videoAlt: string }[]>`SELECT "videoKey", "videoAlt" FROM "Product" WHERE id = ${productId} FOR UPDATE`;
    await tx.product.update({ where: { id: productId }, data: { videoKey: key, videoAlt: alt, videoWidth: width, videoHeight: height } });
    await audit(tx, { staffId: staff.id, action: "video.set", entity: "Product", entityId: productId, before: row?.videoKey ? { key: row.videoKey, alt: row.videoAlt } : undefined, after: { key, alt } });
    return row?.videoKey ?? null;
  });
  if (previous && previous !== key) await removeVideoFiles(previous);
  updateTag(CATALOG_TAG);
  return {};
}

/** Changes the video's description. */
export async function updateVideoAltAction(productId: string, alt: string): Promise<PhotoResult> {
  const staff = await requireStaff("catalog.edit");
  const target = await photoTarget(staff, productId);
  if ("error" in target) return { error: target.error };
  const text = String(alt).trim().slice(0, 200);
  if (!text) return { error: "Describe the video for people who cannot see it." };
  const done = await db.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<{ videoKey: string | null; videoAlt: string }[]>`SELECT "videoKey", "videoAlt" FROM "Product" WHERE id = ${productId} FOR UPDATE`;
    if (!row?.videoKey) return false;
    await tx.product.update({ where: { id: productId }, data: { videoAlt: text } });
    await audit(tx, { staffId: staff.id, action: "video.update", entity: "Product", entityId: productId, before: { alt: row.videoAlt }, after: { alt: text } });
    return true;
  });
  if (!done) return { error: "This video was already removed." };
  updateTag(CATALOG_TAG);
  return {};
}

export async function removeVideoAction(productId: string): Promise<PhotoResult> {
  const staff = await requireStaff("catalog.edit");
  const target = await photoTarget(staff, productId);
  if ("error" in target) return { error: target.error };
  const key = await db.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<{ videoKey: string | null; videoAlt: string }[]>`SELECT "videoKey", "videoAlt" FROM "Product" WHERE id = ${productId} FOR UPDATE`;
    if (!row?.videoKey) return null;
    await tx.product.update({ where: { id: productId }, data: { videoKey: null, videoAlt: "", videoWidth: null, videoHeight: null } });
    await audit(tx, { staffId: staff.id, action: "video.remove", entity: "Product", entityId: productId, before: { key: row.videoKey, alt: row.videoAlt } });
    return row.videoKey;
  });
  await removeVideoFiles(key);
  updateTag(CATALOG_TAG);
  return {};
}

export type QuickEditResult = { error?: string; fields?: Record<string, string>; saved?: string; updatedAt?: string };

/** Price and stock of one piece, from the products list. */
export async function quickEditAction(form: FormData): Promise<QuickEditResult> {
  const staff = await requireStaff("catalog.edit");
  const id = str(form.get("id"));
  if (!/^[a-z0-9]{10,40}$/.test(id)) return { error: "This piece no longer exists." };
  const variantIds = form.getAll("variantId").map(str).slice(0, 31);
  const rows = variantIds.map((variantId) => ({
    variantId,
    price: str(form.get(`price:${variantId}`)).slice(0, 20),
    stock: str(form.get(`stock:${variantId}`)).slice(0, 10),
    stockWas: str(form.get(`stockWas:${variantId}`)).slice(0, 10),
  }));
  try {
    const { updatedAt } = await quickEditProduct(staff, id, rows, str(form.get("updatedAt")));
    updateTag(CATALOG_TAG);
    return { saved: "Saved.", updatedAt };
  } catch (error) {
    if (error instanceof ProductSaveError) return { error: error.message, fields: error.fields };
    throw error;
  }
}

export type BulkResult = { error?: string; done?: string };

/** One action on the pieces ticked in the products list. */
export async function bulkAction(form: FormData): Promise<BulkResult> {
  const staff = await requireStaff("catalog.view");
  const parsed = parseBulkRequest({ action: str(form.get("action")), ids: form.getAll("ids").slice(0, 101).map(str), percent: str(form.get("percent")), collectionId: str(form.get("collectionId")) });
  if (!parsed.ok) return { error: parsed.error };
  try {
    const outcome = await bulkProducts(staff, parsed.request);
    if (outcome.changed.length) updateTag(CATALOG_TAG);
    return { done: bulkSummary(parsed.request.action, outcome) };
  } catch (error) {
    if (error instanceof ProductSaveError) return { error: error.message };
    throw error;
  }
}
