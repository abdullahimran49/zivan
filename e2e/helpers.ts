import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";

/** Waits for fades and reveals to end, then lists every WCAG 2.2 A/AA violation axe can detect. */
async function measureAccessibility(page: Page) {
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
  // WebKit does not list colour transitions (hover, focus) among the page's animations: give the
  // 150–300 ms ones time to settle, so axe never measures a button half-way between its colours.
  if (page.context().browser()?.browserType().name() === "webkit") await page.waitForTimeout(400);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  return results.violations;
}

/** Fails on any WCAG 2.2 A/AA violation axe can detect automatically. */
export async function expectAccessible(page: Page) {
  // After a client-side navigation the new page's title streams in a moment after its content;
  // wait for it so axe does not report a missing title that is still on its way.
  await expect.poll(() => page.title()).not.toBe("");
  let violations = await measureAccessibility(page);
  // Parts that stream in late (the "Ask ZIVAN" button) can start their fade after the wait above, while
  // axe is measuring. When contrast is the only complaint, let the page settle and measure once more:
  // a real contrast problem is still there the second time.
  if (violations.length > 0 && violations.every((v) => v.id === "color-contrast")) violations = await measureAccessibility(page);
  const summary = violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.length} node(s), e.g. ${v.nodes[0]?.target.join(" ")}`);
  expect(summary).toEqual([]);
}

/**
 * WebKit reports requests the page itself cut off (a reload or navigation while a fetch or a Next.js
 * background prefetch was still running) as errors: "Load failed", or "<this site's address> due to
 * access control checks" (a page, a prefetch like ?_rsc=…, or an API call such as
 * /api/account/checkout). Only this site's own addresses are ignored, and only in WebKit. Chrome
 * drops them silently. Nothing reaches the shopper.
 */
function webkitCutOff(page: Page, text: string) {
  return page.context().browser()?.browserType().name() === "webkit" && (/(^|TypeError: )Load failed$/.test(text) || /localhost:\d+\/\S* due to access control checks\.?$/.test(text));
}

/** Collects console errors, ignoring prefetches of pages that are not built yet. */
export function watchConsole(page: Page) {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() !== "error" || /Failed to load resource: .*404/.test(msg.text())) return;
    if (webkitCutOff(page, msg.text())) return;
    // A staff sign-in or code refused by the shared rate limit (the tests wait it out and try again).
    if (/status of 429/.test(msg.text()) && /\/api\/auth\/(sign-in|two-factor\/verify-totp)/.test(msg.location().url)) return;
    errors.push(msg.text());
  });
  page.on("pageerror", (err) => {
    if (webkitCutOff(page, err.message)) return;
    errors.push(err.message);
  });
  return errors;
}

/**
 * Opens a control the way a keyboard user would in Safari. macOS Safari does not focus a button or
 * link that is clicked with the mouse, so "focus goes back to what opened it" is a keyboard promise
 * there; Chrome focuses on click too, so it is tested with a click.
 */
export async function activate(locator: Locator, browserName: string) {
  if (browserName === "webkit") {
    await locator.focus();
    await locator.press("Enter");
  } else await locator.click();
}

/**
 * Chooses a ring size by clicking its box, as a shopper does: the radio inside is visually hidden,
 * and WebKit will not tick a hidden input directly.
 */
export async function pickSize(group: Locator, size: string) {
  await group.locator("label").filter({ has: group.page().getByRole("radio", { name: size, exact: true }) }).click();
  await expect(group.getByRole("radio", { name: size, exact: true })).toBeChecked();
}

/** Safari's Tab moves between form fields only by default; Option+Tab reaches every control. */
export const tabKey = (browserName: string) => (browserName === "webkit" ? "Alt+Tab" : "Tab");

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

/** Phone-sized projects (Chrome and Safari at 375 px). */
export const isMobile = (testInfo: TestInfo) => (testInfo.project.use.viewport?.width ?? 1440) < 768;

/**
 * The demo pieces a listing shows, by name. The staff tests put their own "E2E …" pieces live for
 * a moment (and may run at the same time), so counts leave those out.
 */
export async function demoPieceNames(page: Page) {
  const names = await page.locator("h2.sr-only + ul h3").allTextContents();
  return names.filter((n) => !n.startsWith("E2E "));
}
