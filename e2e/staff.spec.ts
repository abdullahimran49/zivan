import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { attachScreenshot, expectAccessible, watchConsole } from "./helpers";
import { totp } from "./totp";

test.describe.configure({ mode: "serial" });
test.setTimeout(150_000);

const email = (project: string) => `e2e-${project}@zivan.test`;
const password = () => {
  const p = process.env.E2E_STAFF_PASSWORD;
  if (!p) throw new Error("Global setup did not create the staff password");
  return p;
};

let secret = "";
let lastCode = "";

/** A fresh code; waits for the next 30 s window if the current one was just used. */
async function freshCode(page: Page) {
  let code = totp(secret);
  while (code === lastCode) {
    await page.waitForTimeout(1000);
    code = totp(secret);
  }
  lastCode = code;
  return code;
}

async function signInWithPassword(page: Page, project: string, pw = password()) {
  await page.goto("/admin/sign-in");
  await page.getByLabel("Email").fill(email(project));
  await page.getByLabel("Password").fill(pw);
  await page.getByRole("button", { name: "Continue" }).click();
}

test("staff pages need a signed-in account", async ({ page, request }) => {
  await page.goto("/admin/products");
  await expect(page).toHaveURL(/\/admin\/sign-in$/);
  // Nobody can create an account through the auth API.
  const signUp = await request.post("/api/auth/sign-up/email", { data: { email: "intruder@example.com", password: "x".repeat(20), name: "x" } });
  expect(signUp.ok()).toBe(false);
});

test("first sign-in sets up two-step sign-in before anything else", async ({ page }, testInfo) => {
  const errors = watchConsole(page);
  const project = testInfo.project.name;

  await signInWithPassword(page, project, "not-the-password-123");
  await expect(page.getByRole("alert").filter({ hasText: "do not match" })).toBeVisible();
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "staff-sign-in");

  await page.getByLabel("Password").fill(password());
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/admin\/security$/);
  // Every other page sends them back here until 2FA is on.
  await page.goto("/admin/products");
  await expect(page).toHaveURL(/\/admin\/security$/);

  await page.getByLabel("Your password").fill(password());
  await page.getByRole("button", { name: "Start setup" }).click();
  await expect(page.getByRole("img", { name: "QR code for your authenticator app" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Backup codes" }).getByRole("listitem")).toHaveCount(10);
  secret = (await page.getByLabel("Setup key").textContent())!.replace(/\s/g, "");
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "staff-2fa-setup");

  await page.getByLabel("6-digit code").fill("000000" === totp(secret) ? "111111" : "000000");
  await page.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "not right" })).toBeVisible();
  await page.getByLabel("6-digit code").fill(await freshCode(page));
  await page.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /^Hello/ })).toBeVisible();
  // The wrong password and wrong code above are refused with 401, which the browser logs.
  expect(errors.filter((e) => !/status of 401/.test(e))).toEqual([]);
});

test("signs in with a code, then adds, photographs and publishes a piece", async ({ page }, testInfo) => {
  const errors = watchConsole(page);
  const project = testInfo.project.name;
  await signInWithPassword(page, project);
  await expect(page.getByLabel("Code from your authenticator app")).toBeVisible();
  await page.getByLabel("Code from your authenticator app").fill(await freshCode(page));
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /^Hello/ })).toBeVisible();
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "staff-dashboard");

  // A new draft.
  await page.goto("/admin/products/new");
  const name = `E2E ${project} anklet ${Date.now()}`;
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Line").selectOption("FASHION");
  await page.getByLabel("Category").selectOption({ label: "Anklets" });
  await page.getByLabel("Description", { exact: true }).fill("A test piece made by the end-to-end tests.");
  await page.getByRole("button", { name: "Save as draft" }).click();
  await expect(page.getByLabel("Price (Rs)")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Enter the price.")).toBeVisible();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(name); // nothing typed is lost
  await page.getByLabel("Price (Rs)").fill("2,450");
  await page.getByLabel("Stock", { exact: true }).fill("4");
  await page.getByRole("button", { name: "Save as draft" }).click();
  await expect(page).toHaveURL(/\/admin\/products\/\w+\?created=1$/);
  await expect(page.getByRole("status").filter({ hasText: "Draft saved" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "SKU", exact: true })).toHaveValue(/^ZV-FSH-ANK-\d{4}$/);

  // Cannot go live without a photo.
  await page.getByRole("button", { name: "Save and put live" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "at least one photo" })).toBeVisible();

  // Upload a photo (made here: 900 x 1125 JPEG).
  const jpeg = await sharp({ create: { width: 900, height: 1125, channels: 3, background: { r: 214, g: 200, b: 178 } } }).jpeg().toBuffer();
  await page.locator('input[type="file"]').setInputFiles({ name: "anklet.jpg", mimeType: "image/jpeg", buffer: jpeg });
  await expect(page.getByRole("status").filter({ hasText: "1 uploaded." })).toBeVisible({ timeout: 30_000 });
  const thumb = page.getByRole("img", { name });
  await expect(thumb).toBeVisible();
  // The earlier "add a photo" error no longer applies.
  await expect(page.getByRole("alert").filter({ hasText: "at least one photo" })).toHaveCount(0);
  expect(await thumb.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(480);

  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "staff-product-editor");

  await page.getByRole("button", { name: "Save and put live" }).click();
  await expect(page.getByRole("status").filter({ hasText: "live on the shop" })).toBeVisible();

  // On the shop, with the uploaded photo.
  const shopHref = await page.getByRole("link", { name: /View on the shop/ }).getAttribute("href");
  await page.goto(shopHref!);
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page.getByText("Rs 2,450").first()).toBeVisible();
  const photo = page.getByRole("img", { name: new RegExp(`^${name}, photo 1 of 1`) });
  await expect(photo).toBeVisible();
  expect(await photo.getAttribute("srcset")).toMatch(/-480\.webp 480w, .*-960\.webp 960w, .*-1600\.webp 1600w/);

  // Tidy up: archive it, and it leaves the shop.
  await page.goBack();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Archive this piece" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Archived" })).toBeVisible();
  const gone = await page.request.get(shopHref!);
  expect(await gone.text()).toContain('name="robots" content="noindex"');
  expect(errors).toEqual([]);
});
