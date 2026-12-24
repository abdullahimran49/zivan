import { expect, test, type Page } from "@playwright/test";
import { activate, attachScreenshot, expectAccessible, watchConsole } from "./helpers";

async function addZaraHoops(page: Page) {
  await page.goto("/fashion/earrings/zara-hoops");
  await page.getByRole("button", { name: "Add to bag" }).first().click();
  await expect(page.getByRole("status").filter({ hasText: "added" })).toContainText("Zara Hoops added to your bag.");
  await expect(page.getByRole("link", { name: "Bag, 1 item" })).toBeVisible();
}

test.describe("Bag", () => {
  test("shows live prices, delivery and quantity changes", async ({ page }, testInfo) => {
    const errors = watchConsole(page);
    await addZaraHoops(page);
    await page.goto("/bag");
    const summary = page.getByRole("complementary", { name: "Order summary" });
    await expect(summary.getByText("Rs 1,850").first()).toBeVisible();
    await expect(summary.getByText("Rs 250")).toBeVisible(); // under Rs 5,000: flat delivery
    await expect(summary.getByText("Rs 2,100")).toBeVisible();
    await expect(summary.getByText("Add Rs 3,150 more for free delivery.")).toBeVisible();

    await page.getByRole("group", { name: "Quantity of Zara Hoops" }).getByRole("button", { name: "One more" }).click();
    await expect(page.getByRole("link", { name: "Bag, 2 items" })).toBeVisible();
    await expect(summary.getByText("Rs 3,950")).toBeVisible();

    await expectAccessible(page);
    await attachScreenshot(page, testInfo, "bag");

    await page.getByRole("button", { name: /Remove Zara Hoops/ }).click();
    await expect(page.getByText("Your bag is empty")).toBeVisible();
    await expect(page.getByRole("link", { name: "Bag, empty" })).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test.describe("Add to your order", () => {
  test("offers one-tap extras under the bag; an added piece moves into the bag", async ({ page }, testInfo) => {
    const errors = watchConsole(page);
    await addZaraHoops(page);
    await page.goto("/bag");
    await expect(page.getByText("Add Rs 3,150 more for free delivery.")).toBeVisible();
    const extras = page.getByRole("region", { name: "Add to your order" });
    await expect(extras.getByRole("listitem").first()).toBeVisible();
    const count = await extras.getByRole("listitem").count();
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThanOrEqual(4);
    await expect(extras.getByRole("button", { name: "Add Zara Hoops to your bag" })).toHaveCount(0); // never what is in the bag
    await expectAccessible(page);
    await attachScreenshot(page, testInfo, "bag-extras");

    const first = extras.getByRole("button", { name: /^Add .+ to your bag$/ }).first();
    const name = (await first.getAttribute("aria-label"))!.replace(/^Add (.+) to your bag$/, "$1");
    await first.click();
    await expect(page.getByRole("status").filter({ hasText: `${name} added to your bag.` })).toBeAttached();
    await expect(page.getByRole("link", { name: "Bag, 2 items" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Items in your bag" }).getByRole("link", { name, exact: true }).first()).toBeVisible();
    await expect(extras.getByRole("button", { name: `Add ${name} to your bag` })).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

test.describe("Slide-out bag", () => {
  test("opens on Add to bag and from the header, removes pieces, and leads to checkout", async ({ page, browserName }, testInfo) => {
    const errors = watchConsole(page);
    await page.goto("/fashion/earrings/zara-hoops");
    await page.getByRole("button", { name: "Add to bag" }).first().click();
    const drawer = page.getByRole("dialog", { name: /^Your bag/ });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole("status")).toHaveText("Zara Hoops added to your bag.");
    await expect(drawer.getByText("Add Rs 3,150 more for free delivery.")).toBeVisible();
    await expect(drawer.getByText("Rs 1,850").first()).toBeVisible();
    await expectAccessible(page);
    await attachScreenshot(page, testInfo, "bag-drawer");

    // Escape closes it; the header's bag opens it again, without the "added" line.
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    const bagLink = page.getByRole("link", { name: "Bag, 1 item" });
    await activate(bagLink, browserName);
    await expect(drawer).toBeVisible();
    await expect(page).toHaveURL(/\/zara-hoops$/);
    await page.keyboard.press("Escape");
    await expect(bagLink).toBeFocused();

    // Checkout goes to the checkout page and closes the bag.
    await bagLink.click();
    await drawer.getByRole("link", { name: "Checkout" }).click();
    await expect(page).toHaveURL(/\/checkout$/);
    await expect(drawer).toBeHidden();
    // Let checkout finish arriving first: Safari otherwise counts the next page load as interrupted by it.
    await expect(page.getByRole("button", { name: /^Place order/ })).toBeVisible();

    // Removing the last piece empties it.
    await page.goto("/fashion/earrings/zara-hoops");
    await page.getByRole("link", { name: "Bag, 1 item" }).click();
    await drawer.getByRole("button", { name: "Remove Zara Hoops from your bag" }).click();
    await expect(drawer.getByText("Your bag is empty")).toBeVisible();
    await expect(page.getByRole("link", { name: "Bag, empty" })).toBeAttached();
    expect(errors).toEqual([]);
  });

  test("stays open for a shopper who taps Add to bag as soon as the page responds", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "slowing the processor down needs Chrome");
    const errors = watchConsole(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
    // Taps every few milliseconds until the piece is in the bag, before the rest of the page has loaded.
    await page.addInitScript(() => {
      const tap = () => {
        if ((localStorage.getItem("zivan-bag") ?? "").includes("variantId")) return;
        [...document.querySelectorAll("button")].find((b) => /^add to bag/i.test(b.textContent?.trim() ?? ""))?.click();
        setTimeout(tap, 5);
      };
      document.addEventListener("DOMContentLoaded", tap);
    });
    await page.goto("/fashion/earrings/zara-hoops");
    await page.waitForFunction(() => (localStorage.getItem("zivan-bag") ?? "").includes("variantId"));
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    // Long enough for every part of the page to have loaded.
    await page.waitForLoadState("networkidle");
    const drawer = page.getByRole("dialog", { name: /^Your bag/ });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole("status")).toHaveText("Zara Hoops added to your bag.");
    expect(errors).toEqual([]);
  });
});

test.describe("Checkout", () => {
  test("places a cash-on-delivery order and shows the private confirmation", async ({ page }, testInfo) => {
    const errors = watchConsole(page);
    await addZaraHoops(page);
    await page.goto("/bag");
    await page.getByRole("link", { name: "Checkout" }).click();
    await expect(page).toHaveURL(/\/checkout$/);
    const place = page.getByRole("button", { name: "Place order, Rs 2,100" });
    await expect(place).toBeEnabled();

    // Nothing filled in: every required field explains itself.
    await place.click();
    await expect(page.getByRole("alert").filter({ hasText: "Please check the highlighted fields." })).toBeVisible();
    await expect(page.getByLabel("Full name")).toHaveAttribute("aria-invalid", "true");
    // The first field to fix gets the focus, so a phone shows it.
    await expect(page.getByLabel("Full name")).toBeFocused();

    await page.getByLabel("Full name").fill("Test Shopper");
    await page.getByLabel("Mobile number").fill("12345");
    await page.getByLabel("House number and street").fill("House 12, Street 4");
    // A city that is not on the list is refused, with the reason by the box.
    await page.getByLabel("City or town").fill("Lahorre");
    await place.click();
    await expect(page.getByText("Choose your city from the list.").first()).toBeVisible();
    await page.getByLabel("City or town").fill("lahore");
    await place.click();
    // The name was the first refusal; once it is accepted, the second answer has arrived.
    await expect(page.getByLabel("Full name")).not.toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText("Enter a Pakistani mobile number, like 0300 1234567.")).toBeVisible();
    // A failed submit keeps what was typed.
    await expect(page.getByLabel("Full name")).toHaveValue("Test Shopper");

    // A fresh number each run: one number may have only a few orders waiting for confirmation.
    await page.getByLabel("Mobile number").fill(`0300 ${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`);
    await page.getByLabel("Gift wrap with a handwritten note (free)").check();
    await page.getByLabel("Your note").fill("Happy birthday!");
    await expectAccessible(page);
    await attachScreenshot(page, testInfo, "checkout");
    await place.click();

    await expect(page).toHaveURL(/\/order\/[^/]+\.[^/]+$/);
    await expect(page.getByRole("heading", { level: 1, name: "Thank you, Test" })).toBeVisible();
    await expect(page.getByText(/^Order ZV-\d{5,}$/)).toBeVisible();
    await expect(page.getByText("Lahore")).toBeVisible(); // city spelling tidied
    await expect(page.getByText("Gift wrapped, with your note.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Bag, empty" })).toBeVisible();
    await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
    await expectAccessible(page);
    await attachScreenshot(page, testInfo, "order-confirmation");
    expect(errors).toEqual([]);
  });

  test("one mobile number cannot keep placing orders", async ({ page }) => {
    test.setTimeout(120_000);
    // A piece no other test buys, so its stock is never short.
    const mobile = `0304 ${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;
    const tryOrder = async () => {
      await page.goto("/fashion/anklets/ghungroo-anklet");
      // Until the page's script has read the bag, the header says "Bag, empty" whatever is in it, and a
      // tap does nothing yet (a slow browser shows both). So: tap only while the bag really is empty,
      // and look again until it is not; a bag kept from the last try needs no tap at all.
      const bagLink = page.getByRole("link", { name: /^Bag, / }).first();
      await expect(async () => {
        if ((await bagLink.getAttribute("aria-label")) === "Bag, empty") await page.getByRole("button", { name: "Add to bag" }).first().click();
        await expect(page.getByRole("link", { name: /^Bag, \d+ items?$/ }).first()).toBeAttached({ timeout: 3_000 });
      }).toPass({ timeout: 30_000 });
      await page.goto("/checkout");
      await page.getByLabel("Full name").fill("Limit Shopper");
      await page.getByLabel("Mobile number").fill(mobile);
      await page.getByLabel("House number and street").fill("House 1, Street 1");
      await page.getByLabel("City or town").fill("Karachi");
      await page.getByRole("button", { name: /^Place order/ }).click();
    };
    // Five tries are answered: each one places an order, finds the order this bag already placed, or
    // is refused by the rule of three orders waiting for confirmation. Every try counts towards the limit.
    const waiting = page.getByRole("alert").filter({ hasText: "orders waiting for our confirmation call" });
    for (let i = 0; i < 5; i++) {
      await tryOrder();
      await expect.poll(async () => /\/order\/[^/]+\.[^/]+/.test(page.url()) || (await waiting.isVisible())).toBe(true);
    }
    // The sixth try in a day is refused before anything is looked up.
    await tryOrder();
    const refused = page.getByRole("alert").filter({ hasText: "Too many orders from here today" });
    await expect(refused).toBeVisible();
    // A refusal shows by the button that was pressed, on screen, not at the top of the form.
    await expect(refused).toBeInViewport();
    const [alertBox, buttonBox] = await Promise.all([refused.boundingBox(), page.getByRole("button", { name: /^Place order/ }).boundingBox()]);
    expect(buttonBox!.y - (alertBox!.y + alertBox!.height)).toBeLessThan(40);
  });

  test("a tampered order link shows nothing", async ({ page }) => {
    await page.goto("/order/not-an-order.forged-signature");
    await expect(page.getByRole("heading", { name: "This piece has moved on" })).toBeVisible();
  });

  test("an empty bag cannot check out", async ({ page }) => {
    await page.goto("/checkout");
    await expect(page.getByText("Your bag is empty")).toBeVisible();
  });
});

test.describe("Hold release job", () => {
  test("refuses callers without the cron secret", async ({ request }) => {
    expect((await request.get("/api/cron/release-holds")).status()).toBe(401);
    expect((await request.get("/api/cron/release-holds", { headers: { authorization: "Bearer wrong" } })).status()).toBe(401);
    expect((await request.get("/api/cron/release-holds", { headers: { authorization: "Bearer " } })).status()).toBe(401);
  });
});

test.describe("WhatsApp bag reminder", () => {
  test("is offered at checkout, saved only when ticked with a full number, and a bad link explains itself", async ({ page }, testInfo) => {
    const errors = watchConsole(page);
    await addZaraHoops(page);
    await page.goto("/checkout");
    const box = page.getByLabel(/Remind me on WhatsApp if I don.t finish/);
    await expect(box).not.toBeChecked(); // opt-in only
    const saved = page.getByRole("status").filter({ hasText: "we will message you once" });
    await page.getByLabel("Full name").fill("Reminder Test");
    await box.check();
    await page.getByLabel("Mobile number").fill("0300 12");
    await page.waitForTimeout(1200);
    await expect(saved).toHaveCount(0); // not a full number yet: nothing saved
    await page.getByLabel("Mobile number").fill(`0307 ${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`);
    await expect(saved).toBeVisible();
    await expectAccessible(page);
    await attachScreenshot(page, testInfo, "checkout-reminder");
    await box.uncheck();
    await expect(saved).toHaveCount(0);

    await page.goto("/bag/restore/not-a-reminder.forged");
    await expect(page.getByRole("heading", { level: 1, name: "This link has expired" })).toBeVisible();
    await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
    expect(errors).toEqual([]);
  });
});

test.describe("Health check", () => {
  test("answers 200 with nothing but ok, never cached", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.status()).toBe(200);
    expect(res.headers()["cache-control"]).toContain("no-store");
    expect(await res.json()).toEqual({ ok: true });
  });
});
