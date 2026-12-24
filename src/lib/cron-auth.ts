import { createHash, timingSafeEqual } from "node:crypto";

/**
 * True when a request carries the scheduler's bearer token (CRON_SECRET). Both sides are hashed
 * before the constant-time compare, so neither the content nor the length of the secret leaks
 * through timing. With no secret configured every request is refused.
 */
export function isCronRequest(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${secret}`));
}

export const unauthorized = () => new Response("Unauthorized", { status: 401, headers: { "Cache-Control": "no-store" } });
