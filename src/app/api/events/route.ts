import { cookies } from "next/headers";
import { deviceOf, isBot, isVisitorId, MAX_EVENT_BYTES, newVisitorId, optedOut, parseClientEvent, sourceOf, VISITOR_COOKIE, VISITOR_COOKIE_MAX_AGE } from "@/lib/analytics/events";
import { createLimiter } from "@/lib/analytics/limiter";
import { recordEvent } from "@/lib/analytics/record";
import { clientKey } from "@/lib/client-key";

/**
 * Collects the shop's own visit log from its pages. Public, so it trusts nothing it is sent:
 * same-origin browsers only, a size cap, strict validation, a bot filter, and per-visitor and
 * per-address limits. Honours Global Privacy Control and Do Not Track by recording nothing and
 * setting no cookie. Answers 204 with no body, so it reveals nothing about what was stored.
 */

const perVisitor = createLimiter({ limit: 60, windowMs: 60_000 });
const perAddress = createLimiter({ limit: 240, windowMs: 60_000 });

const empty = (status = 204) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

/** Browsers say where a request came from; only our own pages may write here. */
function sameOrigin(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(request.url).origin;
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return empty(403);
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_EVENT_BYTES) return empty(413);
  if (!request.headers.get("content-type")?.startsWith("application/json")) return empty(415);

  const ua = request.headers.get("user-agent") ?? "";
  if (optedOut(request.headers) || isBot(ua)) return empty();

  const raw = await request.text();
  if (raw.length > MAX_EVENT_BYTES) return empty(413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return empty(400);
  }
  const event = parseClientEvent(body);
  if (!event) return empty(400);

  const jar = await cookies();
  let visitorId = jar.get(VISITOR_COOKIE)?.value;
  if (!isVisitorId(visitorId)) {
    visitorId = newVisitorId();
    jar.set(VISITOR_COOKIE, visitorId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: VISITOR_COOKIE_MAX_AGE });
  }

  const address = await clientKey();
  if (!perVisitor.take(visitorId) || (address && !perAddress.take(address))) return empty(429);

  const host = new URL(request.url).hostname;
  await recordEvent({
    visitorId,
    type: event.type,
    path: event.path,
    productId: event.productId,
    source: event.entry ? sourceOf(event.utmSource, event.referrer, host) : null,
    device: deviceOf(ua),
  });
  return empty();
}
