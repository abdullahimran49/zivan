import "server-only";
import { randomBytes } from "node:crypto";
import sharp, { type Metadata } from "sharp";
import { PHOTO_WIDTHS } from "./url";
import { photoStorage } from "./storage";

export const MIN_PHOTO_EDGE = 600;
const FORMATS = new Set(["jpeg", "png", "webp", "avif", "heif", "tiff"]);

export class PhotoError extends Error {}

/**
 * Turns one uploaded photo into three WebP widths and stores them. EXIF orientation is applied and
 * all metadata (camera, GPS) is dropped. Returns the key and the upright size.
 */
export function storeProductPhoto(productId: string, file: Blob) {
  return storePhoto(`products/${productId}/`, file);
}

/** A photo for the home page (the hero). Its key is home/<12 random letters and digits>. */
export function storeHomePhoto(file: Blob) {
  return storePhoto("home/", file);
}

/** A photo for a journal post or content page. Its key is pages/<12 random letters and digits>. */
export function storePagePhoto(file: Blob) {
  return storePhoto("pages/", file);
}

/** Shoppers' phone photos can be smaller than a studio shot; this still fills a review thumbnail sharply. */
export const MIN_REVIEW_PHOTO_EDGE = 400;

/**
 * A customer's review photo. Its key is reviews/<12 random letters and digits>: unguessable, and never
 * shown anywhere until staff publish the review. Metadata (GPS, camera) is dropped like every photo.
 */
export function storeReviewPhoto(file: Blob) {
  return storePhoto("reviews/", file, MIN_REVIEW_PHOTO_EDGE);
}

/** A video's poster frame, stored like a photo under the video's own key (see src/lib/media/videos.ts). */
export function storePosterPhoto(key: string, file: Blob) {
  return storePhoto("", file, MIN_PHOTO_EDGE, key);
}

async function storePhoto(prefix: string, file: Blob, minEdge = MIN_PHOTO_EDGE, fixedKey?: string) {
  const input = Buffer.from(await file.arrayBuffer());
  let meta: Metadata;
  try {
    meta = await sharp(input, { limitInputPixels: 60_000_000 }).metadata();
  } catch {
    throw new PhotoError("That file is not a photo we can read. Use a JPEG, PNG or WebP.");
  }
  if (!meta.format || !FORMATS.has(meta.format)) throw new PhotoError("Use a JPEG, PNG or WebP photo.");
  const upright = (meta.orientation ?? 1) >= 5;
  const width = (upright ? meta.height : meta.width) ?? 0;
  const height = (upright ? meta.width : meta.height) ?? 0;
  if (Math.min(width, height) < minEdge) throw new PhotoError(`This photo is too small. Use one at least ${minEdge} pixels on its shorter side.`);

  const key = fixedKey ?? `${prefix}${randomKeyPart()}`;
  const files = await Promise.all(
    PHOTO_WIDTHS.map(async (w) => ({
      key: `${key}-${w}.webp`,
      body: await sharp(input, { limitInputPixels: 60_000_000 }).rotate().resize({ width: w, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer(),
    })),
  );
  const storage = photoStorage();
  await Promise.all(files.map((f) => storage.put(f.key, f.body, "image/webp")));
  return { key, width, height, remove: () => storage.remove(files.map((f) => f.key)) };
}

/** 12 random lower-case letters and digits, for unguessable file names. */
export const randomKeyPart = () => randomBytes(9).toString("base64url").toLowerCase().replace(/[^a-z0-9]/g, "x");

/** Removes every stored width of these photos. Failures are logged, not thrown: the rows are already gone. */
export async function removePhotoFiles(keys: string[]) {
  if (keys.length === 0) return;
  try {
    await photoStorage().remove(keys.flatMap((k) => PHOTO_WIDTHS.map((w) => `${k}-${w}.webp`)));
  } catch (error) {
    console.error("Could not remove photo files", keys, error);
  }
}
