import { expect, test } from "@playwright/test";
import { attachScreenshot, expectAccessible, watchConsole } from "./helpers";

/** Each test gets its own address, so the per-address limits of one never trip another. */
const address = () => `10.30.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;

test("track order checks its input and never says whether an order exists", async ({ page }, testInfo) => {
  const errors = watchConsole(page);
  await page.setExtraHTTPHeaders({ "x-forwarded-for": address() });
  await page.goto("/track");
  await expect(page.getByRole("heading", { level: 1, name: "Track your order" })).toBeVisible();
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "track");

  await page.getByLabel("Order number").fill("hello");
  await page.getByLabel("Mobile number").fill("0300 1234567");
  await page.getByRole("button", { name: "Find my order" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Enter your order number" })).toBeVisible();

  await page.getByLabel("Order number").fill("ZV-999999999");
  await page.getByLabel("Mobile number").fill("12345");
  await page.getByRole("button", { name: "Find my order" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Enter the mobile number" })).toBeVisible();

  await page.getByLabel("Mobile number").fill("0300 1234567");
  await page.getByRole("button", { name: "Find my order" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "We could not find an order with that number and mobile number." })).toBeVisible();
  expect(errors).toEqual([]);
});

test("guessing the phone for one order number is cut off", async ({ page }, testInfo) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": address() });
  await page.goto("/track");
  // A number no one else uses in this run, so this project's tries are the only ones on it.
  const number = `ZV-${888_000_000 + ["mobile", "desktop", "mobile-safari", "desktop-safari"].indexOf(testInfo.project.name) + 1}`;
  await page.getByLabel("Order number").fill(number);
  const alert = page.locator("#track-error");
  let limited = false;
  for (let i = 0; i < 7 && !limited; i++) {
    await page.getByLabel("Mobile number").fill(`0300 00000${String(i).padStart(2, "0")}`);
    await Promise.all([page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/track")), page.getByRole("button", { name: "Find my order" }).click()]);
    await expect(page.getByRole("button", { name: "Find my order" })).toBeEnabled();
    limited = /Too many tries/.test((await alert.textContent()) ?? "");
  }
  expect(limited).toBe(true);
});

test("exchange pages refuse a forged or malformed order link", async ({ page }) => {
  // The page streams, so the not-found page may arrive with 200: what matters is that no form shows.
  for (const path of ["/order/abc.def/exchange", `/order/${"x".repeat(200)}.y/exchange`]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "This piece has moved on" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Send request" })).toHaveCount(0);
  }
});
