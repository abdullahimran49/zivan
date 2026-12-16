import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "../db";
import { sendDailySummary } from "./daily-summary";

/** The WhatsApp half of the evening summary, against a real Postgres and the WhatsApp outbox folder. */

const now = new Date("2021-05-04T16:00:00Z"); // a quiet day long ago: counts are zero, keys are this run's own
const phone = () => `03${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
let outbox = "";

beforeAll(async () => {
  outbox = await mkdtemp(path.join(tmpdir(), "zivan-summary-"));
  vi.stubEnv("WHATSAPP_OUTBOX_DIR", outbox);
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await db.rateLimit.deleteMany({ where: { key: { startsWith: "summary:whatsapp:2021-05-04:" } } });
  await rm(outbox, { recursive: true, force: true });
  await db.$disconnect();
});

describe("daily summary on WhatsApp", () => {
  it("sends the daily_summary template once a day to each Owner number, and never twice", async () => {
    const a = phone();
    const b = phone();
    vi.stubEnv("SUMMARY_WHATSAPP_TO", `${a}, not a number, ${b}`);

    const first = await sendDailySummary(now);
    expect(first.whatsapp).toEqual({ recipients: 2, sent: 2, skipped: 0, failed: 0 });
    const files = await readdir(outbox);
    expect(files).toHaveLength(2);
    const message = JSON.parse(await readFile(path.join(outbox, files[0]), "utf8"));
    expect(message.template.name).toBe("daily_summary");
    expect(message.template.components[0].parameters).toHaveLength(8);
    expect(message.template.components[0].parameters[0].text).toBe("Tue, 4 May");

    // The job runs again (Vercel can call a cron twice): nothing more is sent.
    const again = await sendDailySummary(now);
    expect(again.whatsapp).toEqual({ recipients: 2, sent: 0, skipped: 2, failed: 0 });
    expect(await readdir(outbox)).toHaveLength(2);
  });

  it("sends nothing on WhatsApp without numbers", async () => {
    vi.stubEnv("SUMMARY_WHATSAPP_TO", "");
    expect((await sendDailySummary(now)).whatsapp).toMatchObject({ recipients: 0, sent: 0 });
  });
});
