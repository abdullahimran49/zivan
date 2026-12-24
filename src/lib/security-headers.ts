/**
 * The Content-Security-Policy sent with every page. Pure; next.config.ts fills it in at build time.
 *
 * Scripts, connections and frames may only come from the shop itself, so an injected script cannot
 * load code from another site or send data to one with fetch, and `script-src-attr 'none'` stops the
 * commonest injection of all, an inline handler such as <img onerror=...>. Inline <script> blocks stay
 * allowed: Next.js writes them into every page, and pages here are static, so they cannot carry a
 * per-request nonce (Next docs: "Partial Prerendering is incompatible with nonce-based CSP").
 *
 * A new outside service the browser talks to (a photo host, a payment page) must be added here.
 */
export type CspSources = {
  /** NEXT_PUBLIC_MEDIA_URL: the public address of product photos and videos. */
  mediaUrl?: string;
  /** R2_ACCOUNT_ID: staff browsers send videos straight to this account's storage. */
  r2AccountId?: string;
  /** NEXT_PUBLIC_SENTRY_DSN: where the browser reports errors. */
  sentryDsn?: string;
  /** `next dev` needs eval and a web socket for hot reloading. */
  dev?: boolean;
};

/** The scheme and host of an address, or null for a path, an empty value or a typing mistake. */
function origin(url: string | undefined) {
  try {
    const { protocol, origin } = new URL(url ?? "");
    return protocol === "https:" || protocol === "http:" ? origin : null;
  } catch {
    return null;
  }
}

export function contentSecurityPolicy({ mediaUrl, r2AccountId, sentryDsn, dev = false }: CspSources) {
  const media = origin(mediaUrl);
  const r2 = r2AccountId && /^[a-z0-9]+$/i.test(r2AccountId) ? `${r2AccountId}.r2.cloudflarestorage.com` : null;
  const directives: Record<string, (string | null | false)[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", dev && "'unsafe-eval'"],
    "script-src-attr": ["'none'"],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", media],
    "media-src": ["'self'", "blob:", media],
    "font-src": ["'self'"],
    // Signed uploads go to the bucket's own subdomain of the account's address.
    "connect-src": ["'self'", r2 && `https://${r2}`, r2 && `https://*.${r2}`, origin(sentryDsn), dev && "ws:"],
    "worker-src": ["'self'", "blob:"],
    "frame-src": ["'none'"],
    "frame-ancestors": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "object-src": ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, sources]) => `${name} ${sources.filter(Boolean).join(" ")}`)
    .join("; ");
}
