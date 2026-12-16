import "server-only";
import { PHOTO_WIDTHS } from "./url";
import { randomKeyPart } from "./photos";
import { photoStorage } from "./storage";
import { VideoError, videoFileProblem } from "./video-rules";
import { uploadToken } from "./video-token";

export { VideoError };

/** Where the video file itself lives; its poster frame uses the photo names (<key>-960.webp). */
export const videoFile = (key: string) => `${key}.mp4`;

/** Who signs local uploads (development and tests only; deployed sites upload straight to R2). */
export const localUploadSecret = () => process.env.BETTER_AUTH_SECRET ?? "";

/**
 * Starts a video upload for a product: a fresh key and an address the browser PUTs the file to.
 * On R2 that is a signed link valid for 10 minutes and for exactly this size; locally it is
 * /admin/video-upload with a signed token. Nothing shows the video until the upload is
 * confirmed (`confirmUploadedVideo`) and saved.
 */
export function startVideoUpload(productId: string, type: string, bytes: number) {
  return startUpload(`products/${productId}/video-`, type, bytes);
}

/** The same for the home page hero's desktop video (key home/video-<random>). */
export function startHomeVideoUpload(type: string, bytes: number) {
  return startUpload("home/video-", type, bytes);
}

async function startUpload(prefix: string, type: string, bytes: number) {
  const problem = videoFileProblem(type, bytes);
  if (problem) throw new VideoError(problem);
  const key = `${prefix}${randomKeyPart()}`;
  const storage = photoStorage();
  if (storage.signedPut) return { key, url: await storage.signedPut(videoFile(key), "video/mp4", bytes) };
  const expires = Date.now() + 10 * 60_000;
  const params = new URLSearchParams({ key, bytes: String(bytes), expires: String(expires), token: uploadToken(key, bytes, expires, localUploadSecret()) });
  return { key, url: `/admin/video-upload?${params}` };
}

/** True when the uploaded file is there and exactly the size that was signed for. */
export async function confirmUploadedVideo(key: string, bytes: number) {
  return (await photoStorage().size(videoFile(key))) === bytes;
}

/** Removes a video and its poster. Failures are logged: the product row has already moved on. */
export async function removeVideoFiles(key: string | null | undefined) {
  if (!key) return;
  try {
    await photoStorage().remove([videoFile(key), ...PHOTO_WIDTHS.map((w) => `${key}-${w}.webp`)]);
  } catch (error) {
    console.error("Could not remove video files", key, error);
  }
}
