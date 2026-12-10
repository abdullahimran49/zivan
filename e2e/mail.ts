import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { expect } from "@playwright/test";

/** The e2e server writes emails to this folder instead of sending them (playwright.config.ts). */
const OUTBOX = path.join(process.cwd(), ".e2e-mail");

/** The latest sign-in email to this address: its code and link. Waits for it to arrive. */
export async function latestSignInEmail(to: string, after = 0) {
  let found: { code: string; link: string } | null = null;
  await expect(async () => {
    const files = (await readdir(OUTBOX).catch(() => [] as string[]))
      .filter((f) => f.endsWith(`-${to}.json`) && Number(f.split("-")[0]) >= after)
      .sort();
    expect(files.length).toBeGreaterThan(0);
    const mail = JSON.parse(await readFile(path.join(OUTBOX, files[files.length - 1]), "utf8")) as { text: string };
    found = { code: mail.text.match(/code is (\d{6})/)![1], link: mail.text.match(/(https?:\/\/\S+\/account\/verify\S+)/)![1] };
  }).toPass({ timeout: 15_000 });
  return found!;
}
