import { expect, test } from "@playwright/test";
import { activate, attachScreenshot, expectAccessible, tabKey, watchConsole } from "./helpers";

/** Each test gets its own address, so the search limit of one never trips another. */
const address = () => `10.40.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": address() });
});

test("the header search shows results as you type and opens one from the keyboard", async ({ page }, testInfo) => {
  const errors = watchConsole(page);
  await page.goto("/");
  const opener = page.getByRole("link", { name: "Search" }).locator("visible=true");
  await opener.click();

  const dialog = page.getByRole("dialog", { name: "Search" });
  const box = dialog.getByRole("combobox", { name: "Search the shop" });
  await expect(box).toBeFocused();
  await expect(dialog.getByRole("button", { name: "Jhumka" })).toBeVisible();
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "search-panel-empty");

  // An Urdu-English spelling finds earrings.
  await box.fill("jhumki");
  const options = dialog.getByRole("option");
  await expect(options.first()).toContainText("Noor Drop Earrings");
  await expect(box).toHaveAttribute("aria-expanded", "true");
  await expect(dialog.getByRole("status")).toContainText("pieces found");
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "search-panel-results");

  // A popular search fills the box.
  await box.fill("");
  await dialog.getByRole("button", { name: "Kara" }).click();
  await expect(box).toHaveValue("Kara");
  await expect(options.filter({ hasText: "Rawan Cuff" })).toBeVisible();

  // Half a word, then arrow down and Enter.
  await box.fill("brac");
  await expect(options.first()).toContainText("Saba Chain Bracelet");
  await box.press("ArrowDown");
  await expect(options.first()).toHaveAttribute("aria-selected", "true");
  await expect(box).toHaveAttribute("aria-activedescendant", (await options.first().getAttribute("id"))!);
  await box.press("Enter");
  await expect(page).toHaveURL(/\/silver\/bracelets\/saba-chain-bracelet$/);
  await expect(page.getByRole("heading", { level: 1, name: "Saba Chain Bracelet" })).toBeVisible();
  await expect(dialog).toBeHidden();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe("");
  expect(errors).toEqual([]);
});

test("Escape closes the search and focus returns to the search button", async ({ page, browserName }) => {
  await page.goto("/");
  const opener = page.getByRole("link", { name: "Search" }).locator("visible=true");
  await activate(opener, browserName);
  await expect(page.getByRole("combobox", { name: "Search the shop" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Search" })).toBeHidden();
  await expect(opener).toBeFocused();

  // Tab stays inside the open panel.
  await opener.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Search" });
  await expect(dialog.getByRole("button", { name: "Jhumka" })).toBeVisible();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press(tabKey(browserName));
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }
});

test("pressing Enter without choosing opens the full results page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Search" }).locator("visible=true").click();
  const box = page.getByRole("combobox", { name: "Search the shop" });
  await box.fill("silver ring");
  await expect(page.getByRole("option").first()).toBeVisible();
  await box.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=silver(%20|\+)ring$/);
  // The two rings, then the bridal set, whose description mentions its ring.
  await expect(page.getByText(/3 pieces for “silver ring”/)).toBeVisible();
  await expect(page.getByRole("heading", { level: 3 }).first()).toHaveText(/Ring$/);
});

test("the results page corrects typos and lists pieces", async ({ page }, testInfo) => {
  const errors = watchConsole(page);
  const res = await page.goto("/search?q=braclet");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: "Search" })).toBeVisible();
  await expect(page.getByText("Showing results for bracelet")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Saba Chain Bracelet" })).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Search the shop" })).toHaveValue("braclet");
  expect(await page.locator('meta[name="robots"]').getAttribute("content")).toMatch(/noindex/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "search-results");
  expect(errors).toEqual([]);
});

test("an empty search suggests popular searches, and a miss says so", async ({ page }, testInfo) => {
  await page.goto("/search");
  await expect(page.getByRole("heading", { name: "Popular searches" })).toBeVisible();
  await page.getByRole("link", { name: "Pendant" }).click();
  await expect(page.getByRole("heading", { name: "Seher Pendant Necklace" })).toBeVisible();

  await page.goto("/search?q=qwxz");
  await expect(page.getByText("No pieces match “qwxz”")).toBeVisible();
  await expect(page.getByRole("link", { name: "Silver rings" }).first()).toBeVisible();
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "search-empty");
});

test("what is searched is shown as text, never run", async ({ page }) => {
  let dialogs = 0;
  page.on("dialog", (d) => {
    dialogs++;
    void d.dismiss();
  });
  const evil = `<img src=x onerror="alert(1)"><script>alert(2)</script>`;
  await page.goto(`/search?q=${encodeURIComponent(evil)}`);
  await expect(page.getByText(/No pieces match/)).toContainText("<img src=x");
  expect(await page.locator("main img[src='x']").count()).toBe(0);
  expect(dialogs).toBe(0);
  // An over-long query is cut to 80 characters.
  await page.goto(`/search?q=${"ring".repeat(100)}`);
  await expect(page.getByText(/No pieces match/)).toBeVisible();
  expect((await page.getByRole("searchbox", { name: "Search the shop" }).inputValue()).length).toBe(80);
});

test("the search button is a plain link to the results page until the shop has loaded", async ({ page }) => {
  await page.goto("/");
  const opener = page.getByRole("link", { name: "Search" }).locator("visible=true");
  await expect(opener).toHaveAttribute("href", "/search");
});

test.describe("the search API", () => {
  test("answers with public product fields only and is never indexed", async ({ request }) => {
    const res = await request.get("/api/search?q=noor", { headers: { "x-forwarded-for": address() } });
    expect(res.status()).toBe(200);
    expect(res.headers()["x-robots-tag"]).toBe("noindex");
    const body = await res.json();
    expect(body.items.map((i: { name: string }) => i.name)).toEqual(expect.arrayContaining(["Noor Drop Earrings", "Noor Bridal Set"]));
    for (const item of body.items) expect(Object.keys(item).sort()).toEqual(["category", "categoryName", "line", "material", "name", "priceMinor", "slug", "stock", ...(item.photo ? ["photo"] : []), ...(item.compareAtMinor ? ["compareAtMinor"] : [])].sort());
  });

  test("refuses absurdly long queries and limits each address", async ({ request }) => {
    const headers = { "x-forwarded-for": address() };
    expect((await request.get(`/api/search?q=${"a".repeat(400)}`, { headers })).status()).toBe(414);
    expect((await request.get("/api/search?q=%20%20", { headers })).status()).toBe(200);
    const statuses: number[] = [];
    for (let i = 0; i < 95; i++) statuses.push((await request.get(`/api/search?q=ring${i}`, { headers })).status());
    expect(statuses.slice(0, 90).every((s) => s === 200)).toBe(true);
    expect(statuses.slice(90)).toContain(429);
  });
});
