import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "../db";
import { checkLimits } from "./check-limits";

/** The daily limits check against a real Postgres, with Neon's API stubbed and emails written to a folder. */
let outbox = "";
const now = new Date("2027-01-11T04:00:00Z");
const clear = () => db.rateLimit.deleteMany({ where: { key: { startsWith: "limits:email:" } } });
const neon = (hours: number) =>
  Response.json({ project: { compute_time_seconds: hours * 3600, data_transfer_bytes: 1000, consumption_period_start: "2027-01-01T00:00:00Z", consumption_period_end: "2027-02-01T00:00:00Z" } });

beforeAll(async () => {
  outbox = await mkdtemp(path.join(tmpdir(), "zivan-limits-"));
  await clear();
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await clear();
});
afterAll(async () => {
  await rm(outbox, { recursive: true, force: true });
  await db.$disconnect();
});

function setUp(answer: () => Response) {
  vi.stubEnv("MAIL_OUTBOX_DIR", outbox);
  vi.stubEnv("SMTP_HOST", "smtp.invalid");
  vi.stubEnv("SMTP_USER", "x");
  vi.stubEnv("SMTP_PASSWORD", "x");
  vi.stubEnv("NEON_API_KEY", "test-key");
  vi.stubEnv("NEON_PROJECT_ID", "test-project");
  vi.stubEnv("LIMITS_ALERT_EMAIL", "dev@zivan.test");
  for (const name of ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"]) vi.stubEnv(name, "");
  vi.stubGlobal("fetch", vi.fn(async () => answer()));
  vi.spyOn(console, "warn").mockImplementation(() => {});
}

describe("daily limits check", () => {
  it("stays quiet while everything is within its limit", async () => {
    setUp(() => neon(20));
    const result = await checkLimits(now);
    expect(result).toMatchObject({ warnings: [], email: "none", failures: [] });
    expect(result.readings.map((r) => r.id)).toEqual(["neon-compute", "neon-transfer", "neon-storage"]);
  });

  it("emails once when the month would run out, not again the next run", async () => {
    setUp(() => neon(50));
    expect(await checkLimits(now)).toMatchObject({ warnings: [{ id: "neon-compute", level: "warn" }], email: "sent" });
    expect((await checkLimits(now)).email).toBe("already");
    const files = await readdir(outbox);
    expect(files).toHaveLength(1);
    const mail = JSON.parse(await readFile(path.join(outbox, files[0]), "utf8"));
    expect(mail).toMatchObject({ to: "dev@zivan.test", subject: "A free plan is filling up" });
    expect(mail.text).toContain("50 of 100 hours used");
  });

  it("tries an alert that failed again on the next run, then sends it only once", async () => {
    setUp(() => neon(90));
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("MAIL_OUTBOX_DIR", ""); // a real send, to a mail server that does not exist
    expect((await checkLimits(now)).email).toBe("failed");
    vi.stubEnv("MAIL_OUTBOX_DIR", outbox);
    expect((await checkLimits(now)).email).toBe("sent");
    expect((await checkLimits(now)).email).toBe("already");
  });

  it("counts every database on the branch, not only the shop's own", async () => {
    setUp(() => neon(20));
    const [{ own }] = await db.$queryRaw<{ own: bigint }[]>`SELECT pg_database_size(current_database()) AS own`;
    const size = (await checkLimits(now)).readings.find((r) => r.id === "neon-storage")!.used;
    expect(size).toBeGreaterThan(Number(own));
  });

  it("still checks the size without Neon's keys", async () => {
    setUp(() => neon(99));
    vi.stubEnv("NEON_API_KEY", "");
    const result = await checkLimits(now);
    expect(result).toMatchObject({ failures: [], warnings: [] });
    expect(result.readings.map((r) => r.id)).toEqual(["neon-storage"]);
  });

  it("reports an answer without the figures as a failure, never as a safe month", async () => {
    setUp(() => Response.json({ project: { consumption_period_start: "2027-01-01T00:00:00Z", consumption_period_end: "2027-02-01T00:00:00Z" } }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await checkLimits(now)).failures).toEqual(["neon"]);
  });

  it("reports a warning it has no way to send as a failure", async () => {
    setUp(() => neon(90));
    vi.stubEnv("SMTP_HOST", "");
    vi.stubEnv("RESEND_API_KEY", "");
    expect((await checkLimits(now)).email).toBe("failed");
    vi.stubEnv("LIMITS_ALERT_EMAIL", "");
    expect((await checkLimits(now)).email).toBe("skipped");
  });

  it("reports a service it cannot read as a failure, and still checks the rest", async () => {
    setUp(() => new Response(null, { status: 401 }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await checkLimits(now);
    expect(result.failures).toEqual(["neon"]);
    expect(result.readings.map((r) => r.id)).toEqual(["neon-storage"]);
  });
});
