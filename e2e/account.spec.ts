import { expect, test, type Page } from "@playwright/test";
import { attachScreenshot, expectAccessible, watchConsole } from "./helpers";
import { latestSignInEmail } from "./mail";

/**
 * Shopper accounts: sign in with an emailed code or link, saved addresses fill checkout, orders
 * placed signed in (or claimed) show in the account, the wishlist follows the shopper to another
 * device and leaves a device on sign-out, and the account can be deleted.
 */

test.describe.configure({ mode: "serial" });

const address = (project: string) => `10.40.${["mobile", "desktop", "mobile-safari", "desktop-safari"].indexOf(project) + 1}.${Math.floor(Math.random() * 250)}`;

async function signInWithCode(page: Page, email: string) {
  const sent = Date.now();
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByText(/We sent a code and a sign-in link to/)).toBeVisible();
  const { code } = await latestSignInEmail(email, sent);
  await page.getByLabel("6-digit code").fill(code);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("a shopper signs in, saves an address that fills checkout, and finds their orders", async ({ page, browser }, testInfo) => {
  // Sign-in sets a Secure __Host- cookie. Chrome keeps Secure cookies on http://localhost, WebKit does
  // not, so a Safari test cannot stay signed in here. The live shop is HTTPS, where Safari keeps it.
  test.skip(testInfo.project.name.endsWith("-safari"), "WebKit drops Secure cookies on http://localhost");
  const errors = watchConsole(page);
  const project = testInfo.project.name;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": address(project) });
  const email = `shopper-${project}-${Date.now()}@example.test`;

  // Signed out, the account asks to sign in and comes back afterwards.
  await page.goto("/account/addresses");
  await expect(page).toHaveURL(/\/account\/sign-in\?next=%2Faccount%2Faddresses$/);
  await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "account-sign-in");

  // A mistyped address and a wrong code are refused, saying what to do.
  await page.getByLabel("Email address").fill("not-an-email");
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Enter your email address, like name@example.com." })).toBeVisible();
  const sent = Date.now();
  await page.getByLabel("Email address").fill(email.toUpperCase());
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByText(`We sent a code and a sign-in link to ${email.slice(0, 2)}•••@example.test`)).toBeVisible();
  const { code } = await latestSignInEmail(email, sent);
  await page.getByLabel("6-digit code").fill(code === "000000" ? "111111" : "000000");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "That code is not right. 4 tries left." })).toBeVisible();
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "account-code");
  await page.getByLabel("6-digit code").fill(code);
  await page.getByRole("button", { name: "Sign in" }).click();

  // Back where they were going: add an address (a refused one keeps what was typed).
  await expect(page.getByRole("heading", { level: 1, name: "Addresses" })).toBeVisible();
  const form = page.getByRole("region", { name: "Add an address" });
  await form.getByLabel("Full name").fill(`Sana ${project}`);
  await form.getByLabel("Mobile number").fill("0300 12");
  await form.getByLabel("House number and street").fill("House 12, Street 4, Gulberg");
  await form.getByLabel("City or town").fill("lahore");
  await form.getByRole("button", { name: "Save address" }).click();
  await expect(form.getByText("Enter a Pakistani mobile number, like 0300 1234567.")).toBeVisible();
  await expect(form.getByLabel("House number and street")).toHaveValue("House 12, Street 4, Gulberg");
  const mobile = `0306 ${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;
  await form.getByLabel("Mobile number").fill(mobile);
  await form.getByRole("button", { name: "Save address" }).click();
  await expect(page.getByText("For checkout", { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("address").first()).toContainText("Lahore");
  // Saved, the form for another address starts empty again.
  await expect(page.getByRole("region", { name: "Add another address" }).getByLabel("Full name")).toHaveValue("");
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "account-addresses");

  // Checkout is filled in from the account, and the order lands in it.
  await page.goto("/fashion/earrings/zara-hoops");
  await page.getByRole("button", { name: "Add to bag" }).first().click();
  await expect(page.getByRole("link", { name: "Bag, 1 item" })).toBeVisible();
  await page.goto("/checkout");
  await expect(page.getByText("This order will be in your account.")).toBeVisible();
  await expect(page.getByLabel("Full name")).toHaveValue(`Sana ${project}`);
  await expect(page.getByLabel("Mobile number")).toHaveValue(mobile);
  await expect(page.getByLabel("City or town")).toHaveValue("Lahore");
  await page.getByRole("button", { name: /^Place order/ }).click();
  const number = (await page.getByText(/^Order ZV-\d{5,}$/).textContent({ timeout: 25_000 }))!.replace("Order ", "");

  // A guest order from another browser, added with its number and mobile.
  const guest = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": address(project) } });
  const other = await guest.newPage();
  const guestMobile = `0307 ${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;
  await other.goto("/fashion/earrings/zara-hoops");
  await other.getByRole("button", { name: "Add to bag" }).first().click();
  await expect(other.getByRole("link", { name: "Bag, 1 item" })).toBeVisible();
  await other.goto("/checkout");
  await expect(other.getByRole("link", { name: "Sign in" })).toBeVisible(); // guests are offered it, never made to
  await other.getByLabel("Full name").fill(`Guest ${project}`);
  await other.getByLabel("Mobile number").fill(guestMobile);
  await other.getByLabel("House number and street").fill("House 3, Street 1");
  await other.getByLabel("City or town").fill("Karachi");
  await other.getByRole("button", { name: /^Place order/ }).click();
  const guestNumber = (await other.getByText(/^Order ZV-\d{5,}$/).textContent({ timeout: 25_000 }))!.replace("Order ", "");
  await guest.close();

  await page.goto("/account");
  await expect(page.getByRole("heading", { level: 1, name: "Hello" })).toBeVisible();
  const orders = page.getByRole("region", { name: "Your orders" });
  await expect(orders.getByRole("link", { name: new RegExp(number) })).toBeVisible();
  await expect(orders.getByRole("link", { name: new RegExp(guestNumber) })).toHaveCount(0);
  await orders.getByText("Add an order you placed without signing in").click();
  await orders.getByLabel("Order number").fill(guestNumber);
  await orders.getByLabel("Mobile number").fill("0300 0000000");
  await orders.getByRole("button", { name: "Add order" }).click();
  await expect(orders.getByRole("alert").filter({ hasText: "We could not find an order with that number" })).toBeVisible();
  await orders.getByLabel("Mobile number").fill(guestMobile);
  await orders.getByRole("button", { name: "Add order" }).click();
  await expect(orders.getByRole("status")).toContainText(`Order ${guestNumber} is now in your account`);
  await page.reload();
  await expect(orders.getByRole("link", { name: new RegExp(guestNumber) })).toBeVisible();
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "account-home");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  // Each order opens its private page.
  await orders.getByRole("link", { name: new RegExp(number) }).click();
  await expect(page.getByRole("heading", { level: 1, name: `Thank you, Sana` })).toBeVisible();
  expect(errors).toEqual([]);
});

test("the wishlist follows the shopper to another device, leaves a device on sign-out, and the account can be deleted", async ({ page, browser }, testInfo) => {
  test.skip(testInfo.project.name.endsWith("-safari"), "WebKit drops Secure cookies on http://localhost (see the test above)");
  const errors = watchConsole(page);
  const project = testInfo.project.name;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": address(project) });
  const email = `wish-${project}-${Date.now()}@example.test`;

  // Saved while signed out, then signing in keeps it on the account.
  await page.goto("/silver/rings/halo-band-ring");
  await page.getByRole("button", { name: "Save Halo Band Ring to wishlist" }).first().click();
  await page.goto("/account/sign-in?next=/wishlist");
  await signInWithCode(page, email);
  await expect(page.getByRole("heading", { level: 1, name: /wishlist/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /Halo Band Ring/ }).first()).toBeVisible();

  // A second device signs in with the emailed link (confirmed with a button) and sees it.
  const phone = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": address(project) } });
  const second = await phone.newPage();
  const sent = Date.now();
  await second.goto("/account/sign-in?next=/wishlist");
  await second.getByLabel("Email address").fill(email);
  await second.getByRole("button", { name: "Email me a code" }).click();
  await expect(second.getByText(/We sent a code/)).toBeVisible();
  const { link } = await latestSignInEmail(email, sent);
  await second.goto(link.replace(/^https?:\/\/[^/]+/, ""));
  await expect(second.getByRole("heading", { level: 1, name: "Sign in to ZIVAN" })).toBeVisible();
  await expectAccessible(second);
  await second.getByRole("button", { name: "Sign in" }).click();
  await expect(second.getByRole("link", { name: /Halo Band Ring/ }).first()).toBeVisible({ timeout: 20_000 });
  // A used link does not work twice.
  await second.goto(link.replace(/^https?:\/\/[^/]+/, ""));
  await second.getByRole("button", { name: "Sign in" }).click();
  await expect(second.getByRole("alert").filter({ hasText: "expired or was already used" })).toBeVisible();

  // Removed on the second device, it is gone from the account (and the first device) too.
  await second.goto("/silver/rings/halo-band-ring");
  const heart = second.getByRole("button", { name: "Save Halo Band Ring to wishlist" }).first();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  // The sync waits for taps to settle, then saves: wait for the account to have it.
  const removedSynced = second.waitForResponse((r) => r.url().endsWith("/api/wishlist/sync") && r.ok() && (r.request().postDataJSON() as { removed: string[] }).removed.length > 0);
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "false");
  await removedSynced;
  await page.goto("/wishlist");
  await expect(page.getByText(/You have not saved any pieces|Nothing saved yet|no pieces/i).first()).toBeVisible({ timeout: 20_000 });

  // Signing out on the second device leaves nothing behind there.
  await second.goto("/silver/rings/halo-band-ring");
  const savedSynced = second.waitForResponse((r) => r.url().endsWith("/api/wishlist/sync") && r.ok() && (r.request().postDataJSON() as { ids: string[] }).ids.length > 0);
  await second.getByRole("button", { name: "Save Halo Band Ring to wishlist" }).first().click();
  await savedSynced;
  await second.goto("/account/details");
  await second.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(second).toHaveURL(/\/$/);
  await second.goto("/silver/rings/halo-band-ring");
  await expect(second.getByRole("button", { name: "Save Halo Band Ring to wishlist" }).first()).toHaveAttribute("aria-pressed", "false");
  await phone.close();

  // Details, then deleting the account (it must be typed), which signs out.
  await page.goto("/account/details");
  await expect(page.getByRole("heading", { level: 1, name: "Your details" })).toBeVisible();
  await page.getByLabel("Your name (optional)").fill(`Hira ${project}`);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible({ timeout: 20_000 });
  // Off the button, so the scan does not catch its hover colour half-way through the fade.
  await page.mouse.move(1, 400);
  await page.waitForTimeout(500);
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "account-details");
  await page.getByRole("button", { name: "Delete my account" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Type DELETE to confirm." })).toBeVisible();
  await page.getByLabel("Type DELETE to confirm").fill("delete");
  await page.getByRole("button", { name: "Delete my account" }).click();
  await expect(page).toHaveURL(/\/\?account=deleted$/, { timeout: 20_000 });
  await page.goto("/account");
  await expect(page).toHaveURL(/\/account\/sign-in/);
  expect(errors).toEqual([]);
});
