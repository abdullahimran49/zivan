import { expect, test } from "@playwright/test";
import { attachScreenshot, expectAccessible, watchConsole } from "./helpers";

/** Each test gets its own address, so the endpoint's limit of one never trips another. */
const address = () => `10.50.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": address() });
});

test("an empty wishlist says how to save pieces", async ({ page }, testInfo) => {
  const errors = watchConsole(page);
  await page.goto("/wishlist");
  await expect(page.getByRole("heading", { level: 1, name: "Wishlist" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Nothing saved yet" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Shop Silver" })).toHaveAttribute("href", "/silver");
  expect(await page.locator('meta[name="robots"]').getAttribute("content")).toMatch(/noindex/);
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "wishlist-empty");
  expect(errors).toEqual([]);
});

test("pieces saved from listings and product pages show on the wishlist, newest first", async ({ page }, testInfo) => {
  const errors = watchConsole(page);
  await page.goto("/silver");
  const halo = page.getByRole("button", { name: "Save Halo Band Ring to wishlist" });
  await expect(halo).toHaveAttribute("aria-pressed", "false");
  await halo.click();
  await expect(halo).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("status").filter({ hasText: "Saved Halo Band Ring to your wishlist" })).toBeAttached();
  await expect(page.getByRole("link", { name: "Wishlist, 1 saved" })).toBeVisible();

  // The product page knows the piece is saved, and saves another.
  await page.goto("/silver/rings/halo-band-ring");
  await expect(page.getByRole("button", { name: "Save Halo Band Ring to wishlist" })).toHaveAttribute("aria-pressed", "true");
  await page.goto("/fashion/earrings/zara-hoops");
  await page.getByRole("button", { name: "Save Zara Hoops to wishlist" }).click();

  await page.goto("/wishlist");
  await expect(page.getByText("2 saved pieces")).toBeVisible();
  const cards = page.getByRole("list").filter({ has: page.getByRole("article") }).getByRole("heading", { level: 3 });
  await expect(cards).toHaveText(["Zara Hoops", "Halo Band Ring"]);
  await expect(page.getByText("Rs 4,950")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "wishlist");

  // Unsaving takes the piece off at once and the list survives a reload.
  await page.getByRole("button", { name: "Save Zara Hoops to wishlist" }).click();
  await expect(cards).toHaveText(["Halo Band Ring"]);
  await page.reload();
  await expect(page.getByText("1 saved piece")).toBeVisible();
  expect(errors).toEqual([]);
});

test("a saved piece that is no longer for sale can be cleared, and a tampered list is ignored", async ({ page }) => {
  await page.goto("/silver");
  await page.getByRole("button", { name: "Save Rawan Cuff to wishlist" }).click();
  await page.evaluate(() => {
    const list = JSON.parse(localStorage.getItem("zivan-wishlist")!);
    list.items.push({ productId: "cmnolongerforsale00001", addedAt: 1 }, { productId: "<img src=x onerror=alert(1)>", addedAt: 2 }, "junk");
    localStorage.setItem("zivan-wishlist", JSON.stringify(list));
  });
  await page.goto("/wishlist");
  await expect(page.getByText("1 saved piece is no longer available.")).toBeVisible();
  await expect(page.getByText("1 saved piece", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Remove it" }).click();
  await expect(page.getByText(/no longer available/)).toBeHidden();
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem("zivan-wishlist")))!).items).toHaveLength(1);

  // Storage that is not even JSON just reads as empty.
  await page.evaluate(() => localStorage.setItem("zivan-wishlist", "{not json"));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Nothing saved yet" })).toBeVisible();
});

test("saving in one tab shows in another", async ({ page, context }) => {
  await page.goto("/wishlist");
  await expect(page.getByRole("heading", { name: "Nothing saved yet" })).toBeVisible();
  const other = await context.newPage();
  await other.goto("/fashion");
  await other.getByRole("button", { name: "Save Sana Cuff to wishlist" }).click();
  await expect(page.getByRole("heading", { level: 3, name: "Sana Cuff" })).toBeVisible();
  await other.close();
});

test.describe("the wishlist endpoint", () => {
  test("returns live pieces only and refuses anything unexpected", async ({ request }) => {
    const headers = { "x-forwarded-for": address() };
    const ok = await request.post("/api/wishlist", { headers, data: { ids: ["cmnolongerforsale00001"] } });
    expect(ok.status()).toBe(200);
    expect(ok.headers()["cache-control"]).toContain("no-store");
    expect(await ok.json()).toEqual({ products: [], unavailable: ["cmnolongerforsale00001"] });

    expect((await request.post("/api/wishlist", { headers, data: { ids: ["../../etc/passwd"] } })).status()).toBe(400);
    expect((await request.post("/api/wishlist", { headers, data: { ids: Array.from({ length: 101 }, (_, i) => `cmproduct${String(i).padStart(6, "0")}`) } })).status()).toBe(400);
    expect((await request.post("/api/wishlist", { headers: { ...headers, "content-type": "text/plain" }, data: "ids" })).status()).toBe(415);
    expect((await request.post("/api/wishlist", { headers: { ...headers, "content-type": "application/json" }, data: "{nope" })).status()).toBe(400);
    expect((await request.post("/api/wishlist", { headers, data: { ids: ["x".repeat(30)], pad: "x".repeat(10_000) } })).status()).toBe(413);
    expect((await request.get("/api/wishlist", { headers })).status()).toBe(405);
  });

  test("limits each address", async ({ request }) => {
    const headers = { "x-forwarded-for": address() };
    const statuses: number[] = [];
    for (let i = 0; i < 65; i++) statuses.push((await request.post("/api/wishlist", { headers, data: { ids: [] } })).status());
    expect(statuses.slice(0, 60).every((s) => s === 200)).toBe(true);
    expect(statuses.slice(60)).toContain(429);
  });
});
