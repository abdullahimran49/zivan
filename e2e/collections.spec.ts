import { expect, test, type Page } from "@playwright/test";
import { attachScreenshot, expectAccessible, watchConsole } from "./helpers";

const rupees = (text: string) => Number(text.replace(/[^0-9]/g, ""));
const prices = (page: Page) => page.getByRole("article").locator("p", { hasText: /^Rs [\d,]+$/ }).allTextContents();

/** Opens the Silver part of the menu: the mega-menu on desktop, the drawer on mobile. */
async function openSilverMenu(page: Page) {
  if ((page.viewportSize()?.width ?? 0) >= 1024) {
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Silver" }).hover();
    return page.locator("header");
  }
  await page.getByRole("button", { name: "Open menu" }).click();
  const silver = page.getByRole("dialog", { name: "Menu" }).locator("details").filter({ hasText: "Silver Jewelry" });
  await silver.getByText("Silver Jewelry").click();
  return silver;
}

test("the menu lists the shop's featured collections, and each one opens", async ({ page, request }) => {
  await page.goto("/");
  // The menu's list is cached and refreshed in the background after a staff edit (the staff tests
  // edit collections at the same time), so it may take a reload to show the shop's featured ones.
  let links = page.locator("nothing-yet");
  await expect(async () => {
    await page.reload();
    const menu = await openSilverMenu(page);
    links = menu.locator('a[href^="/collections/"]');
    await expect(links.filter({ hasText: "Bridal Silver" })).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await expect(links.filter({ hasText: "Everyday Silver" })).toBeVisible();
  // Fashion collections stay under Fashion.
  await expect(links.filter({ hasText: "Gold Tones" })).toHaveCount(0);
  // The staff tests create and delete their own "e2e-" collections at the same time; skip those.
  const hrefs = await links.evaluateAll((as) => as.map((a) => a.getAttribute("href")!));
  for (const href of hrefs.filter((h) => !h.startsWith("/collections/e2e-"))) {
    expect((await request.get(href)).status(), href).toBe(200);
  }
});

test("a collection that is only a price shows under Shop by price, in price order", async ({ page }) => {
  await page.goto("/");
  const openFashion = async () => {
    if ((page.viewportSize()?.width ?? 0) >= 1024) {
      await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Fashion" }).hover();
      return page.locator("header");
    }
    await page.getByRole("button", { name: "Open menu" }).click();
    const fashion = page.getByRole("dialog", { name: "Menu" }).locator("details").filter({ hasText: "Fashion Jewelry" });
    await fashion.getByText("Fashion Jewelry").click();
    return fashion;
  };
  await expect(async () => {
    await page.reload();
    const menu = await openFashion();
    await expect(menu.getByRole("link", { name: "Under Rs 2,000" })).toBeVisible({ timeout: 3_000 });
    const texts = (await menu.getByRole("link").allInnerTexts()).map((t) => t.trim());
    // Straight before the fixed bands (Shop by price), never with Gold Tones under Collections.
    expect(texts.indexOf("Under Rs 3,000") - texts.indexOf("Under Rs 2,000")).toBe(1);
    expect(texts.indexOf("Under Rs 2,000")).toBeGreaterThan(texts.indexOf("Gold Tones"));
  }).toPass({ timeout: 30_000 });
});

test("a hand-picked collection keeps the shop's order and links to its siblings", async ({ page }, testInfo) => {
  const errors = watchConsole(page);
  await page.goto("/collections/bridal-silver");
  await expect(page.getByRole("heading", { level: 1, name: "Bridal Silver" })).toBeVisible();
  await expect(page.getByText("Sterling silver for the wedding day")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Silver Jewelry" })).toHaveAttribute("href", "/silver");
  await expect(page.getByRole("heading", { level: 3 })).toHaveText(["Noor Bridal Set", "Noor Drop Earrings", "Ayla Solitaire Ring", "Seher Pendant Necklace"]);
  const chips = page.getByRole("navigation", { name: "Other collections" });
  await expect(chips.getByRole("link", { name: "Bridal Silver" })).toHaveAttribute("aria-current", "page");
  await expect(chips.getByRole("link", { name: "Everyday Silver" })).toHaveAttribute("href", "/collections/everyday-silver");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "collection-page");
  expect(errors).toEqual([]);
});

test("a rule collection shows only the live pieces that match", async ({ page }) => {
  await page.goto("/collections/under-rs-2000");
  await expect(page.getByRole("heading", { level: 1, name: "Under Rs 2,000" })).toBeVisible();
  const list = await prices(page);
  expect(list.length).toBeGreaterThan(0);
  for (const p of list) expect(rupees(p)).toBeLessThan(2000);
  await expect(page.getByRole("article").filter({ hasText: "Silver" })).toHaveCount(0);
});

test("collections with a page of their own redirect there, and unknown ones are not found", async ({ page, request }) => {
  const newIn = await request.get("/collections/new-in", { maxRedirects: 0 });
  expect(newIn.status()).toBe(308);
  expect(newIn.headers().location).toMatch(/\/new$/);
  const eid = await request.get("/collections/eid", { maxRedirects: 0 });
  expect(eid.headers().location).toMatch(/\/gifts\/eid$/);
  expect((await request.get("/collections/bestsellers")).status()).toBe(200);
  const capitals = await request.get("/collections/Bridal-Silver", { maxRedirects: 0 });
  expect(capitals.status()).toBe(308);
  expect(capitals.headers().location).toMatch(/\/collections\/bridal-silver$/);

  for (const path of ["/collections/nope", "/collections/__proto__", "/collections/bridal-silver-x"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "This piece has moved on" }), path).toBeVisible();
    await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
  }
});

test("the menu's price links open a listing already filtered, and the filter stays in the address", async ({ page }) => {
  await page.goto("/silver?price=5000");
  await expect(page.getByRole("heading", { level: 3, name: "Halo Band Ring" })).toBeVisible();
  // The band is applied once the page is interactive; wait for it rather than racing it.
  await expect.poll(async () => (await prices(page)).map(rupees)).toEqual(expect.arrayContaining([4950]));
  await expect.poll(async () => (await prices(page)).every((p) => rupees(p) < 5000)).toBe(true);

  // A made-up band is ignored rather than trusted.
  await page.goto("/silver?price=1");
  await expect(page.getByRole("heading", { level: 3, name: "Rawan Cuff" })).toBeVisible();

  await page.goto("/fashion?price=3000");
  await expect(page.getByRole("heading", { level: 3, name: "Inaya Kundan Set" })).toHaveCount(0);
  if ((page.viewportSize()?.width ?? 0) >= 1024) {
    await page.getByRole("complementary", { name: "Filters" }).getByRole("radio", { name: "Any price" }).check();
    await expect(page).toHaveURL(/\/fashion$/);
    await expect(page.getByRole("heading", { level: 3, name: "Inaya Kundan Set" })).toBeVisible();
  }
});

test("the home page's Bestsellers link opens the bestsellers collection", async ({ page }) => {
  await page.goto("/");
  await page.locator('a[href="/collections/bestsellers"]').first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Bestsellers" })).toBeVisible();
  await expect(page.getByRole("article").first()).toBeVisible();
});
