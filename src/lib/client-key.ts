import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";

/**
 * A keyed hash of the visitor's IP address, for limits only (stock holds, the visit log). The
 * address itself is never stored. On Vercel the first x-forwarded-for entry is the client.
 */
export async function clientKey() {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim();
  if (!ip || !process.env.ORDER_LINK_SECRET) return undefined;
  return createHmac("sha256", process.env.ORDER_LINK_SECRET).update(`client:${ip}`).digest("base64url").slice(0, 32);
}
