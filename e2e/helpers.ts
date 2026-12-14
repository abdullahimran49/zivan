import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, type TestInfo } from "@playwright/test";

/** Fails on any WCAG 2.2 A/AA violation axe can detect automatically. */
export async function expectAccessible(page: Page) {
  // After a client-side navigation the new page's title streams in a moment after its content;
  // wait for it so axe does not report a missing title that is still on its way.
  await expect.poll(() => page.title()).not.toBe("");
  // Fades and reveals (300–500 ms) start part-transparent; axe measuring contrast mid-fade reports
  // text that is fine once it has arrived. Wait for every finite animation to end (looping ones never do).
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const summary = results.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.length} node(s), e.g. ${v.nodes[0]?.target.join(" ")}`);
  expect(summary).toEqual([]);
}

/** Collects console errors, ignoring prefetches of pages that are not built yet. */
export function watchConsole(page: Page) {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() !== "error" || /Failed to load resource: .*404/.test(msg.text())) return;
    // A staff sign-in or code refused by the shared rate limit (the tests wait it out and try again).
    if (/status of 429/.test(msg.text()) && /\/api\/auth\/(sign-in|two-factor\/verify-totp)/.test(msg.location().url)) return;
    errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

/** Full-page screenshot attached to the report, for the 375/1440 px review. */
export async function attachScreenshot(page: Page, testInfo: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready);
  // From the top, so a sticky header is not captured part-way down a full-page shot.
  await page.evaluate(() => window.scrollTo(0, 0));
  await testInfo.attach(`${name}-${testInfo.project.name}`, {
    body: await page.screenshot({ fullPage: true, animations: "disabled" }),
    contentType: "image/png",
  });
}

export const isMobile = (testInfo: TestInfo) => testInfo.project.name === "mobile";
