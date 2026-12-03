import { afterEach, describe, expect, it, vi } from "vitest";
import { isCronRequest } from "./cron-auth";

const req = (authorization?: string) => new Request("http://localhost/api/cron/x", { headers: authorization ? { authorization } : {} });

describe("cron auth", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("accepts only the exact bearer token", () => {
    vi.stubEnv("CRON_SECRET", "s3cret-value-for-tests");
    expect(isCronRequest(req("Bearer s3cret-value-for-tests"))).toBe(true);
    expect(isCronRequest(req("Bearer s3cret-value-for-test"))).toBe(false);
    expect(isCronRequest(req("bearer s3cret-value-for-tests"))).toBe(false);
    expect(isCronRequest(req("s3cret-value-for-tests"))).toBe(false);
    expect(isCronRequest(req())).toBe(false);
  });

  it("refuses everything when no secret is configured, even an empty bearer", () => {
    vi.stubEnv("CRON_SECRET", "");
    expect(isCronRequest(req("Bearer "))).toBe(false);
    expect(isCronRequest(req())).toBe(false);
  });
});
