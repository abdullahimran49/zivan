import { readdirSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CRON_SCHEDULES, cronJob, monitorConfig } from "./cron";

describe("scheduled jobs", () => {
  it("every job folder has a schedule, and every schedule has a folder", () => {
    const folders = readdirSync("src/app/api/cron").sort();
    expect(Object.keys(CRON_SCHEDULES).sort()).toEqual(folders);
  });

  it("frequent jobs alert after two misses, daily jobs after one", () => {
    expect(monitorConfig("*/5 * * * *")).toMatchObject({ failureIssueThreshold: 2, checkinMargin: 5, timezone: "UTC" });
    expect(monitorConfig("*/30 16 * * *")).toMatchObject({ failureIssueThreshold: 1, checkinMargin: 15 });
    expect(monitorConfig("0 16 * * *")).toMatchObject({ failureIssueThreshold: 1, checkinMargin: 15 });
  });

  it("refuses a job name with no schedule", () => {
    expect(() => cronJob("nope", async () => Response.json({}))).toThrow(/No schedule/);
  });
});

describe("cronJob", () => {
  afterEach(() => vi.unstubAllEnvs());
  const call = (handler: (r: Request) => Promise<Response>, auth?: string) =>
    handler(new Request("http://x/api/cron/orders", { headers: auth ? { authorization: auth } : {} }));

  it("refuses callers without the secret and never runs the job", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret-value");
    const job = vi.fn(async () => Response.json({ ok: true }));
    const res = await call(cronJob("orders", job), "Bearer wrong");
    expect(res.status).toBe(401);
    expect(job).not.toHaveBeenCalled();
  });

  it("runs the job for the scheduler and passes on its answer, failures included", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret-value");
    expect(await (await call(cronJob("orders", async () => Response.json({ cancelled: 2 })), "Bearer s3cret-value")).json()).toEqual({ cancelled: 2 });
    expect((await call(cronJob("orders", async () => Response.json({ failed: 1 }, { status: 502 })), "Bearer s3cret-value")).status).toBe(502);
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const thrown = await call(cronJob("orders", async () => { throw new Error("db down"); }), "Bearer s3cret-value");
    expect(thrown.status).toBe(500);
    expect(await thrown.json()).toEqual({ error: "failed" });
    spy.mockRestore();
  });
});
