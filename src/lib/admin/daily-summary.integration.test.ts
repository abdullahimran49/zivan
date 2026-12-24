import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "../db";
import { sendEmail, type Email } from "../email/resend";
import { sendDailySummary } from "./daily-summary";

/** The evening summary, against a real Postgres, with emails stubbed and WhatsApp's outbox folder. */
vi.mock("../email/resend", async (original) => ({ ...(await original<typeof import("../email/resend")>()), sendEmail: vi.fn(async () => "skipped") }));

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
  await db.rateLimit.deleteMany({ where: { key: { startsWith: "summary:email:2021-05-04:" } } });
  await rm(outbox, { recursive: true, force: true });
  await db.$disconnect();
});

describe("daily summary by email", () => {
  it("a second run reaches only the Owner whose email failed", async () => {
    vi.stubEnv("SUMMARY_WHATSAPP_TO", "");
    const tag = Math.random().toString(36).slice(2, 8);
    const emails = [`summary-a-${tag}@zivan.test`, `summary-b-${tag}@zivan.test`];
    for (const email of emails) await db.staffUser.create({ data: { email, name: "Summary Owner", role: "OWNER", twoFactorEnabled: true } });
    try {
      let down = true;
      const send = vi.mocked(sendEmail).mockImplementation(async (mail: Email) => (mail.to === emails[1] && down ? "failed" : "sent"));
      const sentTo = (to: string) => send.mock.calls.filter(([mail]) => mail.to === to).length;

      expect((await sendDailySummary(now)).failed).toBe(1);
      down = false;
      expect((await sendDailySummary(now)).failed).toBe(0);
      expect((await sendDailySummary(now)).sent).toBe(0);
      expect([sentTo(emails[0]), sentTo(emails[1])]).toEqual([1, 2]);
    } finally {
      vi.mocked(sendEmail).mockReset().mockResolvedValue("skipped");
      await db.staffUser.deleteMany({ where: { email: { in: emails } } });
    }
  });
});

describe("daily summary after a run that died", () => {
  it("the later run sends what the dead one had claimed, and nobody gets it twice", async () => {
    vi.stubEnv("SUMMARY_WHATSAPP_TO", "");
    const tag = Math.random().toString(36).slice(2, 8);
    const emails = [`summary-c-${tag}@zivan.test`, `summary-d-${tag}@zivan.test`];
    for (const email of emails) await db.staffUser.create({ data: { email, name: "Summary Owner", role: "OWNER", twoFactorEnabled: true } });
    try {
      const owner = await db.staffUser.findUniqueOrThrow({ where: { email: emails[1] } });
      const delivered: string[] = [];
      let dies = true;
      vi.mocked(sendEmail).mockImplementation(async (mail: Email) => {
        if (mail.to === emails[1] && dies) return new Promise<never>(() => {}); // the server stops here
        delivered.push(mail.to);
        return "sent";
      });
      const claim = { key: `summary:email:2021-05-04:${owner.id}` };
      void sendDailySummary(now);
      await vi.waitFor(async () => expect(await db.rateLimit.count({ where: claim })).toBe(1));
      dies = false;

      // The scheduler's second try, straight away: not a silent success.
      expect((await sendDailySummary(now)).failed).toBe(1);
      // Half an hour later the claim has ended.
      await db.rateLimit.update({ where: claim, data: { expiresAt: new Date(Date.now() - 1000) } });
      const later = new Date(now.getTime() + 30 * 60_000);
      expect((await sendDailySummary(later)).failed).toBe(0);
      expect((await sendDailySummary(later)).sent).toBe(0);
      expect(delivered.filter((to) => emails.includes(to)).sort()).toEqual(emails);
    } finally {
      vi.mocked(sendEmail).mockReset().mockResolvedValue("skipped");
      await db.staffUser.deleteMany({ where: { email: { in: emails } } });
    }
  });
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

    // The job runs again (the scheduler tries a failed run again): nothing more is sent.
    const again = await sendDailySummary(now);
    expect(again.whatsapp).toEqual({ recipients: 2, sent: 0, skipped: 2, failed: 0 });
    expect(await readdir(outbox)).toHaveLength(2);
  });

  it("tries a number again after its message failed", async () => {
    vi.stubEnv("SUMMARY_WHATSAPP_TO", phone());
    vi.stubEnv("WHATSAPP_OUTBOX_DIR", "");
    vi.stubEnv("WHATSAPP_TOKEN", "test");
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "1");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await sendDailySummary(now)).whatsapp).toMatchObject({ failed: 1 });
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ messages: [{ id: "wamid.summary" }] })));
    expect((await sendDailySummary(now)).whatsapp).toMatchObject({ sent: 1, failed: 0 });
    expect((await sendDailySummary(now)).whatsapp).toMatchObject({ sent: 0, skipped: 1 });
    quiet.mockRestore();
    vi.unstubAllGlobals();
    vi.stubEnv("WHATSAPP_OUTBOX_DIR", outbox);
    vi.stubEnv("WHATSAPP_TOKEN", "");
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "");
  });

  it("without ORDER_LINK_SECRET, stores no part of a number and tells two alike numbers apart", async () => {
    const day = new Date("2021-05-06T16:00:00Z");
    const stored = { key: { startsWith: "summary:whatsapp:2021-05-06:" } };
    const secret = process.env.ORDER_LINK_SECRET;
    vi.stubEnv("ORDER_LINK_SECRET", "");
    vi.stubEnv("SUMMARY_WHATSAPP_TO", "0300 1117788, 0301 2227788"); // the same last four digits
    try {
      expect((await sendDailySummary(day)).whatsapp).toMatchObject({ sent: 2, skipped: 0 });
      const keys = (await db.rateLimit.findMany({ where: stored })).map((r) => r.key);
      expect(keys).toHaveLength(2);
      expect(keys.join()).not.toContain("7788");
    } finally {
      vi.stubEnv("ORDER_LINK_SECRET", secret ?? "");
      await db.rateLimit.deleteMany({ where: stored });
    }
  });

  it("sends nothing on WhatsApp without numbers", async () => {
    vi.stubEnv("SUMMARY_WHATSAPP_TO", "");
    expect((await sendDailySummary(now)).whatsapp).toMatchObject({ recipients: 0, sent: 0 });
  });
});
