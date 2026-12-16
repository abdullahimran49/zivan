import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const sendMail = vi.fn();
vi.mock("nodemailer", () => ({ default: { createTransport: vi.fn(() => ({ sendMail })) } }));

const { emailConfigured, sendEmail, smtpSettings } = await import("./resend");

const KEYS = ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "SMTP_FROM", "RESEND_API_KEY", "SUMMARY_FROM_EMAIL", "MAIL_OUTBOX_DIR", "VERCEL_ENV"];
const saved: Record<string, string | undefined> = {};
const email = { to: "a@example.com", subject: "Hi", html: "<p>Hi</p>", text: "Hi", idempotencyKey: "k", from: "ZIVAN <onboarding@resend.dev>" };

beforeEach(() => {
  for (const k of KEYS) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
  process.env.VERCEL_ENV = "production"; // no outbox
  sendMail.mockReset();
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  vi.unstubAllGlobals();
});

describe("email settings", () => {
  it("needs host, user and password for SMTP, and defaults to port 465 over TLS", () => {
    process.env.SMTP_HOST = "smtp.gmail.com";
    process.env.SMTP_USER = "shop@gmail.com";
    expect(smtpSettings()).toBeNull();
    process.env.SMTP_PASSWORD = "app password";
    expect(smtpSettings()).toMatchObject({ port: 465, secure: true, from: "shop@gmail.com" });
    process.env.SMTP_PORT = "587";
    process.env.SMTP_FROM = "ZIVAN <shop@gmail.com>";
    expect(smtpSettings()).toMatchObject({ port: 587, secure: false, from: "ZIVAN <shop@gmail.com>" });
  });

  it("counts as configured with SMTP alone, or Resend with a sender", () => {
    expect(emailConfigured()).toBe(false);
    process.env.RESEND_API_KEY = "re_x";
    expect(emailConfigured()).toBe(false);
    expect(emailConfigured("ZIVAN <a@zivan.pk>")).toBe(true);
    delete process.env.RESEND_API_KEY;
    Object.assign(process.env, { SMTP_HOST: "smtp.gmail.com", SMTP_USER: "shop@gmail.com", SMTP_PASSWORD: "p" });
    expect(emailConfigured()).toBe(true);
  });
});

describe("sendEmail", () => {
  it("sends through SMTP as the signed-in address when SMTP is set up, even with Resend set", async () => {
    Object.assign(process.env, { SMTP_HOST: "smtp.gmail.com", SMTP_USER: "shop@gmail.com", SMTP_PASSWORD: "p", RESEND_API_KEY: "re_x" });
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    sendMail.mockResolvedValue({});
    expect(await sendEmail(email)).toBe("sent");
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ from: "shop@gmail.com", to: "a@example.com", subject: "Hi" }));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reports a refused SMTP send as failed", async () => {
    Object.assign(process.env, { SMTP_HOST: "smtp.gmail.com", SMTP_USER: "shop@gmail.com", SMTP_PASSWORD: "bad" });
    sendMail.mockRejectedValue(Object.assign(new Error("Invalid login"), { responseCode: 535 }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await sendEmail(email)).toBe("failed");
  });

  it("skips when nothing is configured", async () => {
    expect(await sendEmail(email)).toBe("skipped");
  });
});
