import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";
import { contentSecurityPolicy } from "./src/lib/security-headers";

/**
 * Security headers on every response. The content policy (src/lib/security-headers.ts) lets the
 * browser load and contact only the shop and the services set up here, read at build time: after
 * changing one of these settings, redeploy. HSTS keeps browsers on HTTPS.
 */
const contentPolicy = contentSecurityPolicy({
  mediaUrl: process.env.NEXT_PUBLIC_MEDIA_URL,
  r2AccountId: process.env.R2_ACCOUNT_ID,
  sentryDsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  dev: process.env.NODE_ENV === "development",
});

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentPolicy },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  // forbidden() for staff pages a role may not open (renders src/app/admin/forbidden.tsx).
  // Photos are downscaled in the browser before upload (src/components/admin/photo-manager.tsx), so one
  // photo stays well under Vercel's 4.5 MB request limit.
  experimental: { authInterrupts: true, serverActions: { bodySizeLimit: "4mb" } },
  partialPrefetching: true,
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Staff pages and exports: never indexed, never kept by shared caches or the browser's back cache.
      { source: "/admin/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }, { key: "Cache-Control", value: "private, no-store" }] },
      // Refund receipts open on their own: sandboxed, nothing loads but the image itself.
      { source: "/admin/exchanges/:id/proof", headers: [{ key: "Content-Security-Policy", value: "default-src 'none'; img-src 'self'; frame-ancestors 'none'; sandbox" }] },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

/**
 * Sentry's build step uploads source maps (so error reports show real file and line numbers) when
 * SENTRY_AUTH_TOKEN, SENTRY_ORG and SENTRY_PROJECT are set, then deletes them from the build so
 * they are never served. Without them it changes nothing. Runtime setup: src/instrumentation*.ts.
 */
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  telemetry: false,
  widenClientFileUpload: true,
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN, deleteSourcemapsAfterUpload: true },
  // Vercel bills a prerender write only when the page changed: keep Sentry from changing them.
  deterministicPrerenders: true,
  // The browser SDK loads when the page is idle (src/instrumentation-client.ts), without tracing.
  suppressOnRouterTransitionStartWarning: true,
  routeManifestInjection: false,
  // Errors only: leave out tracing, replay and debug code, so shoppers on slow phones download less.
  bundleSizeOptimizations: {
    excludeDebugStatements: true,
    excludeTracing: true,
    excludeReplayIframe: true,
    excludeReplayShadowDom: true,
    excludeReplayWorker: true,
  },
});
