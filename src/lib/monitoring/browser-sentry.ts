import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "./sentry-options";

/** Loaded on demand by src/instrumentation-client.ts. */
export function startBrowserSentry() {
  Sentry.init(sentryOptions());
}
