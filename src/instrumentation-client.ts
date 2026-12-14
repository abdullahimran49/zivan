/**
 * Error reporting in the browser (see src/lib/monitoring/sentry-options.ts). Only when a DSN is
 * set, and only once the page is idle: the SDK never competes with the page for a slow phone's
 * bandwidth or main thread. An error in the first moments is still caught by the server's report
 * or the next one.
 */
if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
  const start = () => void import("./lib/monitoring/browser-sentry").then((m) => m.startBrowserSentry());
  if ("requestIdleCallback" in window) window.requestIdleCallback(start, { timeout: 5000 });
  else setTimeout(start, 3000);
}
