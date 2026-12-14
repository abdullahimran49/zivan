/**
 * Keeps personal data out of error reports. Every event Sentry would send (server or browser)
 * passes through `scrubEvent` first: shoppers' mobile numbers and email addresses are masked,
 * private order and sign-in links lose their token, query strings are dropped, and cookies,
 * headers, request bodies and user details are removed. Pure, so it is tested on its own.
 */

/** Pakistani mobile numbers in any common spelling (0300 1234567, +92 300-1234567, 923001234567). */
const PHONE = /(?<!\d)(?:\+?92|0)[\s-]?3\d{2}[\s-]?\d{7}(?!\d)/g;
/** Any other run of 10 or more digits (card-like numbers, numbers typed without a prefix). */
const LONG_DIGITS = /(?<!\d)\d{10,}(?!\d)/g;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/** Signed links that open an order (and everything under it). */
const ORDER_LINK = /\/order\/[^/?#\s"'<>]+/g;
/** Tokens and codes in a query string quoted inside a message (sign-in links, discount codes). */
const SECRET_PARAM = /([?&](?:token|code|key|secret)=)[^&#\s"'<>]+/gi;

export function scrubText(text: string): string {
  return text
    .replace(EMAIL, "[email]")
    .replace(ORDER_LINK, "/order/[token]")
    .replace(SECRET_PARAM, "$1[hidden]")
    .replace(PHONE, "[phone]")
    .replace(LONG_DIGITS, "[number]");
}

/** Like scrubText, and also drops the query string (search words, tokens, utm tags). */
export function scrubUrl(url: string): string {
  const q = url.indexOf("?");
  return scrubText(q === -1 ? url : url.slice(0, q));
}

const URL_KEYS = new Set(["url", "from", "to", "transaction", "request_url"]);

/** An error's digest is the reference a shopper sees on the error page: a long number, but not personal. */
const KEEP_KEYS = new Set(["digest"]);

function scrubValue(value: unknown, key: string, depth: number): unknown {
  if (typeof value === "string") {
    if (KEEP_KEYS.has(key)) return value;
    return URL_KEYS.has(key) ? scrubUrl(value) : scrubText(value);
  }
  if (depth > 8 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((v) => scrubValue(v, key, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) out[k] = scrubValue(v, k, depth + 1);
  return out;
}

type Scrubbable = {
  user?: unknown;
  request?: { url?: string; cookies?: unknown; headers?: unknown; data?: unknown; query_string?: unknown; env?: unknown };
  [key: string]: unknown;
};

/** Returns a copy of a Sentry event with personal data removed. */
export function scrubEvent<T extends object>(event: T): T {
  const e = scrubValue(event, "", 0) as Scrubbable;
  delete e.user;
  if (e.request) {
    const { url } = e.request;
    e.request = url ? { url: scrubUrl(url) } : {};
  }
  return e as T;
}
