import { randomBytes } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { signUpForNewsletter } from "./newsletter";

const run = randomBytes(4).toString("hex");
const email = `news-${run}@example.test`;

afterAll(async () => {
  await db.newsletterSignup.deleteMany({ where: { email } });
  await db.$disconnect();
});

describe("newsletter sign-ups", () => {
  it("saves a normalised address once, with the same answer the second time", async () => {
    expect(await signUpForNewsletter(`  NEWS-${run}@Example.TEST `)).toEqual({ ok: true });
    expect(await signUpForNewsletter(email)).toEqual({ ok: true });
    expect(await db.newsletterSignup.count({ where: { email } })).toBe(1);
  });

  it("refuses an address that is not an email", async () => {
    expect(await signUpForNewsletter("not-an-email")).toMatchObject({ ok: false });
    expect(await signUpForNewsletter(undefined)).toMatchObject({ ok: false });
  });
});
