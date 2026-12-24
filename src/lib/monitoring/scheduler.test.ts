import { describe, expect, it, vi } from "vitest";
import schedule from "../../../scripts/scheduler/schedule.json";
import worker, { dueJobs, runJobs } from "../../../scripts/scheduler/worker";

const env = { SITE_URL: "https://shop.example", CRON_SECRET: "s3cret" };
const at = (time: string) => new Date(`2026-12-24T${time}:00Z`);
const HALF_HOURLY = ["publish-scheduled", "whatsapp", "release-holds", "abandoned-checkouts"];

describe("scheduler: what is due", () => {
  it("runs the frequent jobs every half hour and the others at their own time", () => {
    expect(dueJobs(at("09:30"))).toEqual(HALF_HOURLY);
    expect(dueJobs(at("09:00"))).toEqual([...HALF_HOURLY, "orders"]);
    expect(dueJobs(at("16:00"))).toEqual([...HALF_HOURLY, "orders", "daily-summary"]);
    expect(dueJobs(at("04:00"))).toEqual([...HALF_HOURLY, "orders", "check-limits"]);
    expect(dueJobs(at("09:05"))).toEqual([]);
    // The daily messages run again half an hour later, for a run that died mid-send.
    expect(dueJobs(at("16:30"))).toEqual([...HALF_HOURLY, "daily-summary"]);
    expect(dueJobs(at("04:30"))).toEqual([...HALF_HOURLY, "check-limits"]);
    expect(dueJobs(at("22:30"))).toEqual([...HALF_HOURLY, "prune-events"]);
  });

  it("every job falls on the hour or half hour, so the worker reaches it and the database can sleep", () => {
    const day = Array.from({ length: 48 }, (_, i) => new Date(Date.UTC(2026, 11, 24, 0, i * 30)));
    const reached = new Set(day.flatMap((d) => dueJobs(d)));
    expect([...reached].sort()).toEqual(Object.keys(schedule).sort());
    for (const cron of Object.values(schedule)) {
      expect(cron).toMatch(/^(0|30|\*\/30) (\*|\d+) \* \* \*$/);
    }
  });
});

describe("scheduler: running jobs", () => {
  it("calls each job in turn with the secret, and never follows a redirect", async () => {
    const fetcher = vi.fn(async () => Response.json({}));
    expect(await runJobs(["orders", "whatsapp"], env, fetcher as unknown as typeof fetch)).toEqual([]);
    const calls = fetcher.mock.calls as unknown as [URL, RequestInit][];
    expect(calls.map(([url]) => String(url))).toEqual(["https://shop.example/api/cron/orders", "https://shop.example/api/cron/whatsapp"]);
    expect(calls[0][1]).toMatchObject({ headers: { authorization: "Bearer s3cret" }, redirect: "manual" });
  });

  it("tries a failed job once more, and carries on with the rest", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(Response.json({}))
      .mockRejectedValueOnce(new TypeError("network"))
      .mockResolvedValueOnce(new Response(null, { status: 307 }))
      .mockResolvedValueOnce(Response.json({}));
    expect(await runJobs(["orders", "whatsapp", "release-holds"], env, fetcher)).toEqual(["whatsapp (answered 307)"]);
    expect(fetcher).toHaveBeenCalledTimes(5);
  });

  it("does not repeat a job that timed out: it may still be running", async () => {
    const fetcher = vi.fn().mockRejectedValue(new DOMException("too slow", "TimeoutError"));
    expect(await runJobs(["orders"], env, fetcher)).toEqual(["orders (TimeoutError)"]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("refuses to send the secret without https, or to run without a secret", async () => {
    const fetcher = vi.fn();
    await expect(runJobs(["orders"], { ...env, SITE_URL: "http://shop.example" }, fetcher)).rejects.toThrow(/https/);
    await expect(runJobs(["orders"], { ...env, CRON_SECRET: "" }, fetcher)).rejects.toThrow(/CRON_SECRET/);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("between jobs, only opens the health check (no secret, no database)", async () => {
    const fetcher = vi.fn(async () => Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetcher);
    await worker.scheduled({ scheduledTime: at("09:35").getTime() }, env);
    const calls = fetcher.mock.calls as unknown as [URL, RequestInit][];
    expect(calls.map(([url]) => String(url))).toEqual(["https://shop.example/api/health"]);
    expect(calls[0][1].headers).toBeUndefined();
    vi.unstubAllGlobals();
  });

  it("marks the run as failed when a job fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 401 })));
    await expect(worker.scheduled({ scheduledTime: at("09:30").getTime() }, env)).rejects.toThrow(/release-holds \(answered 401\)/);
    vi.unstubAllGlobals();
  });
});
