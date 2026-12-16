import { readFile } from "node:fs/promises";
import path from "node:path";
import { isSafeKey, LOCAL_UPLOAD_DIR } from "@/lib/media/storage";

const CACHE = "public, max-age=31536000, immutable";

/**
 * Serves photos and videos uploaded in development from .uploads. Deployed sites serve them from R2
 * instead. Videos answer byte ranges (206), which Safari needs to play them at all.
 */
export async function GET(request: Request, { params }: RouteContext<"/media/[...key]">) {
  const key = (await params).key.join("/");
  if (process.env.VERCEL || process.env.NEXT_PUBLIC_MEDIA_URL || !isSafeKey(key)) return new Response("Not found", { status: 404 });
  let body: Buffer;
  try {
    body = await readFile(path.join(LOCAL_UPLOAD_DIR, key));
  } catch {
    return new Response("Not found", { status: 404 });
  }
  if (key.endsWith(".webp")) return new Response(new Uint8Array(body), { headers: { "Content-Type": "image/webp", "Cache-Control": CACHE } });

  const headers = { "Content-Type": "video/mp4", "Accept-Ranges": "bytes", "Cache-Control": CACHE };
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (!range || (!range[1] && !range[2])) return new Response(new Uint8Array(body), { headers: { ...headers, "Content-Length": String(body.length) } });
  const size = body.length;
  const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (start >= size || start > end) return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${size}` } });
  return new Response(new Uint8Array(body.subarray(start, end + 1)), {
    status: 206,
    headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
  });
}
