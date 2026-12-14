import { scrubEvent } from "./scrub";

/**
 * Sentry settings shared by the server, edge and browser. Nothing is sent unless
 * NEXT_PUBLIC_SENTRY_DSN is set (a DSN is public by design: it only lets a client send events).
 * No performance tracing and no session replay: errors only, which keeps within Sentry's free
 * plan and keeps shoppers' screens out of it. Every event is scrubbed of personal data first.
 */
export function sentryOptions() {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  return {
    dsn,
    enabled: Boolean(dsn),
    environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.VERCEL_ENV ?? "development",
    release: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ?? process.env.VERCEL_GIT_COMMIT_SHA,
    sendDefaultPii: false,
    beforeSend: <T extends object>(event: T) => scrubEvent(event),
  };
}
