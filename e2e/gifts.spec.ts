import { expect, test } from "@playwright/test";
import { attachScreenshot, expectAccessible, watchConsole } from "./helpers";

const rupees = (text: string) => Number(text.replace(/[^0-9]/g, ""));

test("the gifting hub offers occasions, recipients, prices and sets", async ({ page }, testInfo) => {
  const errors = watchConsole(page);
  const res = await page.goto("/gifts");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: /A gift they will keep forever/ })).toBeVisible();
  await expect(page.getByText("Unworn pieces can be exchanged within 7 days of delivery.")).toBeVisible();

  const occasions = page.getByRole("region", { name: "Occasion" });
  for (const name of ["Eid", "Wedding", "Birthday", "Anniversary"]) await expect(occasions.getByRole("link", { name: new RegExp(`^${name}`) })).toBeVisible();
  await expect(page.getByRole("region", { name: "Who it is for" }).getByRole("link", { name: /^For him/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Price" }).getByRole("link", { name: /Under Rs 3,000/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Shop \d+ pieces/ })).toHaveAttribute("href", "/sets");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "gifts-hub");

  await occasions.getByRole("link", { name: /^Eid/ }).click();
  await expect(page).toHaveURL(/\/gifts\/eid$/);
  await expect(page.getByRole("heading", { level: 1, name: "Eid gifts" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 3, name: "Inaya Kundan Set" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("an occasion edit lists its curated pieces and links to the other occasions", async ({ page }, testInfo) => {
  await page.goto("/gifts/wedding");
  await expect(page.getByRole("heading", { level: 1, name: "Wedding gifts" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Gifts" })).toHaveAttribute("href", "/gifts");
  const chips = page.getByRole("navigation", { name: "Gifts by occasion" });
  await expect(chips.getByRole("link", { name: "Wedding" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { level: 3 })).toHaveText(["Noor Bridal Set", "Inaya Kundan Set", "Noor Drop Earrings", "Ayla Solitaire Ring"]);
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "gifts-wedding");
});

test("a price edit shows only pieces in its band", async ({ page }) => {
  await page.goto("/gifts/under-rs-3000");
  await expect(page.getByRole("heading", { level: 1, name: "Gifts under Rs 3,000" })).toBeVisible();
  const prices = await page.getByRole("article").locator("p", { hasText: /^Rs [\d,]+$/ }).allTextContents();
  expect(prices.length).toBeGreaterThan(0);
  for (const p of prices) expect(rupees(p)).toBeLessThan(3000);

  await page.goto("/gifts/luxury");
  const luxury = await page.getByRole("article").locator("p", { hasText: /^Rs [\d,]+$/ }).allTextContents();
  expect(luxury.length).toBeGreaterThan(0);
  for (const p of luxury) expect(rupees(p)).toBeGreaterThanOrEqual(10000);
});

test("an unknown gift edit is a real 404", async ({ request }) => {
  for (const path of ["/gifts/nope", "/gifts/__proto__", "/gifts/EID", "/gifts/eid/extra", "/gifts/%E0%A4"]) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(404);
  }
});

test("New in and Sets list pieces from both lines", async ({ page }, testInfo) => {
  await page.goto("/new");
  await expect(page.getByRole("heading", { level: 1, name: "New in" })).toBeVisible();
  await expect(page.getByRole("article").first()).toBeVisible();
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "new-in");

  await page.goto("/sets");
  await expect(page.getByRole("heading", { level: 1, name: "Sets" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 3 })).toHaveText(["Noor Bridal Set", "Inaya Kundan Set"]);
  await expect(page.getByRole("navigation", { name: "Sets by line" }).getByRole("link", { name: "Silver sets" })).toHaveAttribute("href", "/silver/sets");
  await expectAccessible(page);
});

test("every Shop by category tile on the home page opens that category from both lines", async ({ page, request }, testInfo) => {
  await page.goto("/");
  const tiles = page.getByRole("region", { name: "Shop by category" }).getByRole("link");
  const hrefs = await tiles.evaluateAll((links) => links.map((a) => a.getAttribute("href")!));
  expect(hrefs).toEqual(["/rings", "/necklaces", "/earrings", "/bracelets", "/anklets", "/sets"]);
  for (const href of hrefs) expect((await request.get(href)).status(), href).toBe(200);

  await tiles.filter({ hasText: /^Rings$/ }).click();
  await expect(page).toHaveURL(/\/rings$/);
  await expect(page.getByRole("heading", { level: 1, name: "Rings" })).toBeVisible();
  const names = await page.getByRole("article").getByRole("heading", { level: 3 }).allTextContents();
  expect(names).toEqual(expect.arrayContaining(["Halo Band Ring", "Laila Stack Rings, set of 3"])); // one of each line
  await expect(page.getByRole("navigation", { name: "Rings by line" }).getByRole("link", { name: "Fashion rings" })).toHaveAttribute("href", "/fashion/rings");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/rings$/);
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "category-both-lines");
});

test("the home page gifting band leads to real gift pages", async ({ page, request }) => {
  await page.goto("/");
  const hrefs = await page.locator('a[href^="/gifts"]').evaluateAll((links) => [...new Set(links.map((a) => a.getAttribute("href")!))]);
  expect(hrefs.length).toBeGreaterThan(8);
  for (const href of hrefs) expect((await request.get(href)).status(), href).toBe(200);
});
