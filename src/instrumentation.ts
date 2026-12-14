import * as Sentry from "@sentry/nextjs";
import type { Instrumentation } from "next";
import { sentryOptions } from "@/lib/monitoring/sentry-options";

/** Error reporting for the server and edge runtimes (see src/lib/monitoring/sentry-options.ts). */
export function register() {
  Sentry.init(sentryOptions());
}

/**
 * Errors thrown while rendering, in Route Handlers, Server Actions and Proxy. Tagged with the
 * error's digest, the reference the error pages show a shopper, so staff can find the report.
 */
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  const digest = typeof error === "object" && error !== null && "digest" in error ? String(error.digest) : undefined;
  Sentry.withScope((scope) => {
    if (digest) scope.setTag("digest", digest);
    Sentry.captureRequestError(error, request, context);
  });
};
