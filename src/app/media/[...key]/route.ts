import { readFile } from "node:fs/promises";
import path from "node:path";
import { isSafeKey, LOCAL_UPLOAD_DIR } from "@/lib/media/storage";

/** Serves photos uploaded in development from .uploads. Deployed sites serve them from R2 instead. */
export async function GET(_request: Request, { params }: RouteContext<"/media/[...key]">) {
  const key = (await params).key.join("/");
  if (process.env.VERCEL || process.env.NEXT_PUBLIC_MEDIA_URL || !isSafeKey(key)) return new Response("Not found", { status: 404 });
  try {
    const body = await readFile(path.join(LOCAL_UPLOAD_DIR, key));
    return new Response(new Uint8Array(body), { headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable" } });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
