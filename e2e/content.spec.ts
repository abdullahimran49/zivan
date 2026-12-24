import { expect, test } from "@playwright/test";
import { attachScreenshot, expectAccessible, watchConsole } from "./helpers";

const pages = [
  { path: "/shipping", heading: "Shipping and delivery", shot: "shipping" },
  { path: "/returns", heading: "Returns and exchanges", shot: "returns" },
  { path: "/size-guide", heading: "Size guide", shot: "size-guide" },
  { path: "/care", heading: "Care guide", shot: "care" },
  { path: "/faq", heading: "Frequently asked questions", shot: "faq" },
  { path: "/about", heading: "About ZIVAN", shot: "about" },
  { path: "/contact", heading: "Contact us", shot: "contact" },
  { path: "/privacy", heading: "Privacy", shot: "privacy" },
  { path: "/terms", heading: "Terms of sale", shot: "terms" },
  { path: "/journal", heading: "Journal", shot: "journal" },
];

for (const p of pages) {
  test(`${p.path} renders, is accessible and fits the screen`, async ({ page }, testInfo) => {
    const errors = watchConsole(page);
    const res = await page.goto(p.path);
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: p.heading })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Home" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expectAccessible(page);
    await attachScreenshot(page, testInfo, p.shot);
    expect(errors).toEqual([]);
  });
}

test("every footer link leads to a page", async ({ page, request }) => {
  await page.goto("/");
  const hrefs = await page.getByRole("contentinfo").getByRole("link").evaluateAll((links) => links.map((a) => a.getAttribute("href")!).filter((h) => h.startsWith("/")));
  expect(hrefs).toEqual(expect.arrayContaining(["/new", "/gifts", "/sets"]));
  for (const href of hrefs) {
    const res = await request.get(href);
    expect(res.status(), href).toBe(200);
    // Every page carries the not-found text in its payload, so check the page title instead.
    expect((await res.text()).match(/<title>([^<]*)<\/title>/)?.[1], href).not.toMatch(/not found/i);
  }
});

test("shipping and returns quote the shop's real fees and window", async ({ page }) => {
  await page.goto("/shipping");
  await expect(page.getByText(/Delivery is Rs 250 anywhere in Pakistan, and free on orders of Rs 5,000 or more/)).toBeVisible();
  await page.goto("/returns");
  await expect(page.getByText(/within 7 days of delivery/).first()).toBeVisible();
  await expect(page.getByText(/a Rs 250 delivery fee, once/)).toBeVisible();
});

test("FAQ answers open in place and are described for search engines", async ({ page }) => {
  await page.goto("/faq");
  const answer = page.getByText("Yes. Every piece in Silver Jewelry is 925 sterling silver", { exact: false });
  await expect(answer).toBeHidden();
  await page.getByText("Is your silver real?").click();
  await expect(answer).toBeVisible();
  const data = JSON.parse((await page.locator('script[type="application/ld+json"]').last().textContent())!);
  expect(data["@type"]).toBe("FAQPage");
  expect(data.mainEntity.length).toBeGreaterThan(10);
});

test("the ring sizer prints alone, on one page, at true scale", async ({ page, browserName }) => {
  await page.goto("/size-guide");
  await expect(page.getByRole("button", { name: "Print the ring sizer" })).toBeVisible();
  await expect(page.getByRole("img", { name: /Ring sizer strip/ })).toBeVisible();
  await page.emulateMedia({ media: "print" });
  // The rest of the page leaves the layout, so it cannot add blank pages after the sizer.
  await expect(page.locator("h1")).toBeHidden();
  await expect(page.getByRole("contentinfo")).toBeHidden();
  const sizer = page.locator("#ring-sizer svg");
  await expect(sizer).toBeVisible();
  // 100 mm wide at 96 CSS px per inch.
  expect(Math.round((await sizer.boundingBox())!.width)).toBe(Math.round((100 / 25.4) * 96));
  // Only Chrome can make a PDF from a test: count its pages.
  if (browserName === "chromium") {
    const pdf = (await page.pdf({ format: "A4" })).toString("latin1");
    expect(pdf.match(/\/Type\s*\/Page(?!s)/g)).toHaveLength(1);
  }
});
