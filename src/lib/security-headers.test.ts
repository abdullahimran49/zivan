import { describe, expect, it } from "vitest";
import { contentSecurityPolicy } from "./security-headers";

const directive = (policy: string, name: string) => policy.split("; ").find((d) => d.startsWith(`${name} `))?.slice(name.length + 1);

describe("contentSecurityPolicy", () => {
  it("allows only the shop itself when no outside service is set up", () => {
    const policy = contentSecurityPolicy({});
    expect(policy).not.toMatch(/https?:|\*|null|false|undefined|unsafe-eval|ws:/);
    expect(directive(policy, "script-src")).toBe("'self' 'unsafe-inline'");
    expect(directive(policy, "script-src-attr")).toBe("'none'");
    expect(directive(policy, "connect-src")).toBe("'self'");
    expect(directive(policy, "frame-ancestors")).toBe("'none'");
  });

  it("adds the photo host, this account's storage and Sentry, by host only", () => {
    const policy = contentSecurityPolicy({ mediaUrl: "https://media.zivan.pk/", r2AccountId: "abc123", sentryDsn: "https://key@o1.ingest.sentry.io/42" });
    expect(directive(policy, "img-src")).toBe("'self' data: blob: https://media.zivan.pk");
    expect(directive(policy, "media-src")).toContain("https://media.zivan.pk");
    expect(directive(policy, "connect-src")).toBe("'self' https://abc123.r2.cloudflarestorage.com https://*.abc123.r2.cloudflarestorage.com https://o1.ingest.sentry.io");
    expect(directive(policy, "script-src")).not.toContain("https:");
  });

  it("never lets a badly typed setting add to the policy", () => {
    expect(contentSecurityPolicy({ mediaUrl: "/media", r2AccountId: "x; script-src *", sentryDsn: "nonsense" })).toBe(contentSecurityPolicy({}));
  });

  it("allows hot reloading only in development", () => {
    expect(directive(contentSecurityPolicy({ dev: true }), "script-src")).toContain("'unsafe-eval'");
  });
});
