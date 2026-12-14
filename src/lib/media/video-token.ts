import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Local development has no R2 to sign uploads for, so /admin/video-upload accepts a PUT carrying
 * this token instead: it names the key, the exact size and an expiry, signed with the server's secret.
 */
export function uploadToken(key: string, bytes: number, expires: number, secret: string) {
  return createHmac("sha256", secret).update(`${key}|${bytes}|${expires}`).digest("base64url");
}

export function checkUploadToken(key: string, bytes: number, expires: number, token: string, secret: string, now = Date.now()) {
  if (!secret || !Number.isFinite(expires) || expires < now) return false;
  const want = Buffer.from(uploadToken(key, bytes, expires, secret));
  const got = Buffer.from(token);
  return want.length === got.length && timingSafeEqual(want, got);
}
