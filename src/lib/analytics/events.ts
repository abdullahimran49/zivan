/**
 * First-party visit log (plan v2: "Visitors, conversion and funnel had no data source"). Pure rules
 * shared by the collection endpoint and its tests. What is stored per event: a random visitor id
 * from our own cookie, the event type, the page path (no query string, which can hold phone numbers
 * or tokens), an optional product id, where the visit came from and the kind of device. Never an IP
 * address, a user agent string, a name or a phone number.
 */

export const VISITOR_COOKIE = "zv_vid";
export const VISITOR_COOKIE_MAX_AGE = 365 * 24 * 60 * 60;
/** Events are deleted after this many days. */
export const EVENT_RETENTION_DAYS = 400;
/** Largest request body the endpoint reads, in bytes. A real event is about 200. */
export const MAX_EVENT_BYTES = 2048;

/** Sent by the browser. "order_placed" is recorded only by the server, so it cannot be faked. */
export const clientEventTypes = ["page_view", "product_view", "add_to_cart", "checkout_started"] as const;
export type ClientEventType = (typeof clientEventTypes)[number];
export const eventTypes = [...clientEventTypes, "order_placed"] as const;
export type EventType = (typeof eventTypes)[number];

export const sources = ["instagram", "facebook", "google", "whatsapp", "tiktok", "youtube", "direct", "other"] as const;
export type Source = (typeof sources)[number];

/** 16 random bytes, base64url: what newVisitorId makes. Anything else in the cookie is replaced. */
export const isVisitorId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{22}$/.test(v);

export function newVisitorId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const isProductId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(v);

/** The page path alone: no query or fragment, only shop pages, at most 200 characters. */
export function cleanPath(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return null;
  const path = value.split(/[?#]/)[0];
  if (path.length > 200 || /[^\x21-\x7e]/.test(path)) return null;
  if (/^\/(admin|api|media|_next|preview)(\/|$)/.test(path)) return null;
  // An order page's address is its private key: only "an order page" is recorded, never which.
  if (/^\/order\//.test(path)) return "/order";
  return path;
}

/** `entry` marks the first page of a visit (a full page load); only it carries where the visit came from. */
export type ClientEvent = { type: ClientEventType; path: string; productId: string | null; entry: boolean; referrer: string | null; utmSource: string | null };

/** Validates what the browser sent. Null for anything unexpected, so bad input is simply dropped. */
export function parseClientEvent(body: unknown): ClientEvent | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  if (!(clientEventTypes as readonly unknown[]).includes(b.type)) return null;
  const type = b.type as ClientEventType;
  const path = cleanPath(b.path);
  if (!path) return null;
  const needsProduct = type === "product_view" || type === "add_to_cart";
  if (needsProduct !== isProductId(b.productId)) return null;
  const short = (v: unknown, max: number) => (typeof v === "string" && v.length > 0 && v.length <= max ? v : null);
  const entry = type === "page_view" && b.entry === true;
  return { type, path, productId: needsProduct ? (b.productId as string) : null, entry, referrer: entry ? short(b.referrer, 500) : null, utmSource: entry ? short(b.utmSource, 60) : null };
}

const sourceHosts: [RegExp, Source][] = [
  [/(^|\.)(instagram\.com|l\.instagram\.com)$/, "instagram"],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, "facebook"],
  // google.com, google.pk, google.com.pk, google.co.uk; not google.evil.example.
  [/(^|\.)google\.(com|co)?(\.?[a-z]{2})?$/, "google"],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, "whatsapp"],
  [/(^|\.)tiktok\.com$/, "tiktok"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"],
];

/**
 * Where a visit came from: a utm_source tag first, then the referring site. Visits from our own
 * pages (moving around the shop) have no source. Unknown sites count as "other", never their name.
 */
export function sourceOf(utmSource: string | null, referrer: string | null, siteHost: string): Source | null {
  if (utmSource) {
    const tag = utmSource.toLowerCase().trim();
    const known = sources.find((s) => s !== "direct" && s !== "other" && (tag === s || tag.startsWith(s) || (s === "instagram" && tag === "ig") || (s === "facebook" && tag === "fb") || (s === "whatsapp" && tag === "wa")));
    return known ?? "other";
  }
  if (!referrer) return "direct";
  let host: string;
  try {
    host = new URL(referrer).hostname.toLowerCase();
  } catch {
    return "other";
  }
  if (host === siteHost.toLowerCase()) return null;
  return sourceHosts.find(([re]) => re.test(host))?.[1] ?? "other";
}

export const deviceOf = (userAgent: string) => (/Mobi|Android|iPhone|iPad|iPod|Opera Mini|IEMobile/i.test(userAgent) ? "mobile" : "desktop");

/** Crawlers, link previews (WhatsApp, Facebook) and test browsers are not visitors. */
export const isBot = (userAgent: string) =>
  userAgent.trim().length < 10 || /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|facebookexternalhit|^whatsapp\/|curl|wget|python|httpclient|go-http|node-fetch|axios/i.test(userAgent);

/** The browser asked not to be tracked (Global Privacy Control or Do Not Track). */
export const optedOut = (headers: Headers) => headers.get("sec-gpc") === "1" || headers.get("dnt") === "1";
