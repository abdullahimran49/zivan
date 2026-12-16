import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { localUploadSecret, videoFile } from "@/lib/media/videos";
import { VIDEO_RULES } from "@/lib/media/video-rules";
import { checkUploadToken } from "@/lib/media/video-token";
import { isSafeKey, LOCAL_UPLOAD_DIR } from "@/lib/media/storage";

/**
 * Development and tests only: takes the PUT of a product video that, on a deployed site, goes
 * straight to R2 with a signed link. The token (from `startVideoUpload`, given only to staff who may
 * edit the piece) names the key, the exact size and an expiry.
 */
export async function PUT(request: Request) {
  if (process.env.VERCEL || process.env.R2_BUCKET) return new Response("Not found", { status: 404 });
  const q = new URL(request.url).searchParams;
  const key = q.get("key") ?? "";
  const bytes = Number(q.get("bytes"));
  const file = videoFile(key);
  if (!isSafeKey(file) || !checkUploadToken(key, bytes, Number(q.get("expires")), q.get("token") ?? "", localUploadSecret())) {
    return new Response("Forbidden", { status: 403 });
  }
  const body = Buffer.from(await request.arrayBuffer());
  if (body.length !== bytes || body.length > VIDEO_RULES.maxBytes) return new Response("Wrong size", { status: 400 });
  const target = path.join(LOCAL_UPLOAD_DIR, file);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, body);
  return new Response(null, { status: 204 });
}
