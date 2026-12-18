import { execSync } from "node:child_process";
import { expect, test, type Cookie, type Page } from "@playwright/test";
import sharp from "sharp";
import { attachScreenshot, expectAccessible, watchConsole } from "./helpers";
import { totp } from "./totp";

test.describe.configure({ mode: "serial" });
// Long: both projects share the sign-in limit (10 a minute per address), so a sign-in may wait a minute or two.
test.setTimeout(300_000);

const email = (project: string) => `e2e-${project}@zivan.test`;
const password = () => {
  const p = process.env.E2E_STAFF_PASSWORD;
  if (!p) throw new Error("Global setup did not create the staff password");
  return p;
};

/** As e2e/global-setup.ts does: the Owner for this project with the run's password and no 2FA. */
function resetOwner(project: string) {
  execSync("npx tsx scripts/staff-owner.ts", {
    stdio: "inherit",
    env: { ...process.env, STAFF_OWNER_EMAIL: email(project), STAFF_OWNER_NAME: `E2E ${project}`, STAFF_OWNER_PASSWORD: password() },
  });
  sessions.delete(project);
}

/** A 1.5 s, 720 x 900 MP4 recorded in the browser from a changing canvas: a real, playable test video. */
async function recordClip(page: Page) {
  const base64 = await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 720, height: 900 });
    const g = canvas.getContext("2d")!;
    let frame = 0;
    const timer = setInterval(() => {
      g.fillStyle = `hsl(${(frame += 12)}, 40%, 75%)`;
      g.fillRect(0, 0, 720, 900);
    }, 40);
    const type = ["video/mp4;codecs=avc1", "video/mp4"].find((t) => MediaRecorder.isTypeSupported(t))!;
    const recorder = new MediaRecorder(canvas.captureStream(25), { mimeType: type });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.start();
    await new Promise((r) => setTimeout(r, 1500));
    const stopped = new Promise((r) => (recorder.onstop = r));
    recorder.stop();
    await stopped;
    clearInterval(timer);
    const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
    let binary = "";
    for (const b of bytes) binary += String.fromCharCode(b);
    return btoa(binary);
  });
  return Buffer.from(base64, "base64");
}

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
  // Both projects share the sign-in limit (10 a minute per address): with the right password, wait
  // out "Too many attempts" and try again, rather than wait for a code box that never comes.
  for (let attempt = 1; ; attempt++) {
    await page.goto("/admin/sign-in");
    await page.getByLabel("Email").fill(email(project));
    await page.getByLabel("Password").fill(pw);
    await page.getByRole("button", { name: "Continue" }).click();
    if (pw !== password()) return;
    // Next: the code box, or (before 2FA is set up) the security page.
    const next = page.getByLabel("Code from your authenticator app").or(page.getByRole("heading", { level: 1, name: "Sign-in security" }));
    const limited = page.getByRole("alert").filter({ hasText: "Too many attempts" });
    await expect(next.or(limited)).toBeVisible({ timeout: 30_000 });
    if (!(await limited.isVisible())) return;
    if (attempt === 3) throw new Error("Sign-in was still limited after three tries");
    await page.waitForTimeout(61_000);
  }
}

/** Enters a fresh code and signs in, waiting out the code limit (10 a minute per address) if it is hit. */
async function enterCode(page: Page) {
  for (let attempt = 1; ; attempt++) {
    await page.getByLabel("Code from your authenticator app").fill(await freshCode(page));
    await page.getByRole("button", { name: "Sign in" }).click();
    const hello = page.getByRole("heading", { level: 1, name: /^Hello/ });
    const limited = page.getByRole("alert").filter({ hasText: "Too many attempts" });
    await expect(hello.or(limited)).toBeVisible({ timeout: 15_000 }); // first dashboard render after sign-in
    if (await hello.isVisible()) return;
    if (attempt === 3) throw new Error("The code step was still limited after three tries");
    await page.waitForTimeout(61_000);
  }
}

/**
 * Signed in with password and code, reusing the session of an earlier test in this project when it
 * is still good. Sign-in allows 10 tries a minute per address, and both projects run at once, so
 * the later tests here do not each sign in again (the sign-in itself is tested above).
 */
const sessions = new Map<string, Cookie[]>();
async function signIn(page: Page, project: string) {
  const saved = sessions.get(project);
  if (saved) {
    await page.context().addCookies(saved);
    await page.goto("/admin");
    // The dashboard greets a signed-in account; an expired session lands on the sign-in page instead.
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });
    if (await page.getByRole("heading", { level: 1, name: /^Hello/ }).isVisible()) return;
  }
  await signInWithPassword(page, project);
  await enterCode(page);
  sessions.set(project, await page.context().cookies());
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
  // These tests run in order, so a failure later on retries them all. 2FA was turned on in the
  // first try: reset the Owner (password kept, 2FA off, signed out) so this tests a first sign-in again.
  if (testInfo.retry > 0) resetOwner(project);

  await signInWithPassword(page, project, "not-the-password-123");
  await expect(page.getByRole("alert").filter({ hasText: "do not match" })).toBeVisible();
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "staff-sign-in");

  await signInWithPassword(page, project);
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
  await expect(page.getByRole("heading", { level: 1, name: /^Hello/ })).toBeVisible({ timeout: 15_000 }); // first dashboard render after sign-in
  // The wrong password and wrong code above are refused with 401, which the browser logs.
  expect(errors.filter((e) => !/status of 401/.test(e))).toEqual([]);
});

test("signs in with a code, then adds, photographs and publishes a piece", async ({ page }, testInfo) => {
  const errors = watchConsole(page);
  const project = testInfo.project.name;
  await signInWithPassword(page, project);
  await expect(page.getByLabel("Code from your authenticator app")).toBeVisible();
  await enterCode(page);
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
  // Generous: both projects share one local database connection, and this save waits its turn.
  await expect(page).toHaveURL(/\/admin\/products\/\w+\?created=1$/, { timeout: 25_000 });
  await expect(page.getByRole("status").filter({ hasText: "Draft saved" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "SKU", exact: true })).toHaveValue(/^ZV-FSH-ANK-\d{4}$/);

  // Cannot go live without a photo.
  await page.getByRole("button", { name: "Save and put live" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "at least one photo" })).toBeVisible();

  // Upload a photo (made here: 900 x 1125 JPEG).
  const jpeg = await sharp({ create: { width: 900, height: 1125, channels: 3, background: { r: 214, g: 200, b: 178 } } }).jpeg().toBuffer();
  await page.locator('input[type="file"][accept^="image/"]').setInputFiles({ name: "anklet.jpg", mimeType: "image/jpeg", buffer: jpeg });
  await expect(page.getByRole("status").filter({ hasText: "1 uploaded." })).toBeVisible({ timeout: 30_000 });
  // Kept, with a warning: 900 px on the short side, and one flat colour (nothing in focus).
  await expect(page.getByText("anklet.jpg: added. It is smaller than 1200 pixels on its shorter side, so it may look soft on large screens.")).toBeVisible();
  await expect(page.getByText("anklet.jpg: added. It looks out of focus. A sharper photo sells better.")).toBeVisible();
  await expect(page.getByText("Small photo: it may look soft on large screens.", { exact: false })).toBeVisible();
  const thumb = page.getByRole("img", { name });
  await expect(thumb).toBeVisible();
  // The earlier "add a photo" error no longer applies.
  await expect(page.getByRole("alert").filter({ hasText: "at least one photo" })).toHaveCount(0);
  expect(await thumb.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(480);

  // A short video (recorded here, in the browser: 720 x 900 MP4). Described first.
  const video = page.getByRole("region", { name: "Video" });
  await video.locator('input[type="file"]').setInputFiles({ name: "clip.mp4", mimeType: "video/mp4", buffer: await recordClip(page) });
  await video.getByRole("button", { name: "Upload video" }).click();
  await expect(video.getByText("Describe the video for people who cannot see it.")).toBeVisible();
  await video.getByLabel("Describe the video").fill("The anklet turning in daylight");
  await video.getByRole("button", { name: "Upload video" }).click();
  await expect(video.getByRole("status").filter({ hasText: "Video added." })).toBeVisible({ timeout: 30_000 });
  await expect(video.getByLabel("The anklet turning in daylight, video")).toBeVisible();

  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "staff-product-editor");

  // The last save, exactly as the shop will show it, while it is still a draft. Buying is switched off.
  const editorUrl = page.url();
  const productId = new URL(editorUrl).pathname.split("/").pop()!;
  await expect(page.getByRole("link", { name: /Preview the last save/ })).toHaveAttribute("href", `/preview/product/${productId}`);
  await page.goto(`/preview/product/${productId}`);
  await expect(page.getByRole("region", { name: "Preview" })).toContainText("a draft: shoppers cannot see it yet");
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "In listings" })).toBeVisible();
  await expect(page.getByLabel("The anklet turning in daylight, video")).toBeVisible();
  expect(await page.getByRole("button", { name: "Add to bag", includeHidden: true }).first().evaluate((b) => Boolean(b.closest("[inert]")))).toBe(true);
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "staff-product-preview");
  const signedOut = await page.context().browser()!.newContext({ baseURL: new URL(editorUrl).origin });
  const outsider = await signedOut.newPage();
  await outsider.goto(`/preview/product/${productId}`);
  await expect(outsider).toHaveURL(/\/admin\/sign-in$/);
  await signedOut.close();
  await page.goto(editorUrl);

  await page.getByRole("button", { name: "Save and put live" }).click();
  await expect(page.getByRole("status").filter({ hasText: "live on the shop" })).toBeVisible();

  // On the shop, with the uploaded photo.
  const shopHref = await page.getByRole("link", { name: /View on the shop/ }).getAttribute("href");
  await page.goto(shopHref!);
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page.getByText("Rs 2,450").first()).toBeVisible();
  const zoomButton = page.getByRole("button", { name: new RegExp(`^Zoom in: ${name}.*photo 1 of 1`) });
  const photo = zoomButton.locator("img");
  await expect(photo).toBeVisible();
  expect(await photo.getAttribute("srcset")).toMatch(/-480\.webp 480w, .*-960\.webp 960w, .*-1600\.webp 1600w/);
  // The video is second in the gallery: its poster frame, nothing loaded until played, and it
  // answers byte ranges (Safari plays nothing without them).
  const clip = page.getByLabel("The anklet turning in daylight, video");
  await expect(clip).toBeVisible();
  await expect(clip).toHaveAttribute("preload", "none");
  await expect(clip).toHaveAttribute("poster", /-960\.webp$/);
  expect(await clip.evaluate((v: HTMLVideoElement) => v.autoplay)).toBe(false);
  const clipSrc = await clip.locator("source").getAttribute("src");
  expect(clipSrc).toMatch(/\.mp4$/);
  const part = await page.request.get(clipSrc!, { headers: { range: "bytes=0-99" } });
  expect(part.status()).toBe(206);
  expect(part.headers()["content-range"]).toMatch(/^bytes 0-99\/\d+$/);
  expect((await part.body()).length).toBe(100);
  // Full screen, the largest size.
  await zoomButton.click();
  await expect(page.getByRole("dialog").locator("img")).toHaveAttribute("src", /-1600\.webp$/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Tidy up: archive it, and it leaves the shop.
  await page.goBack();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Archive this piece" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Archived" })).toBeVisible();
  // A checkout running at the same moment marks the catalog stale (not expired), so one stale
  // copy can be served while it refreshes in the background. It must be gone straight after.
  await expect.poll(async () => (await page.request.get(shopHref!)).text(), { timeout: 10_000 }).toContain('name="robots" content="noindex"');
  expect(errors).toEqual([]);
});

test("works an order from confirmation to cash received, with a packing slip", async ({ page }, testInfo) => {
  const errors = watchConsole(page);
  const project = testInfo.project.name;

  // A shopper orders.
  await page.goto("/fashion/earrings/zara-hoops");
  await page.getByRole("button", { name: "Add to bag" }).first().click();
  await expect(page.getByRole("link", { name: "Bag, 1 item" })).toBeVisible();
  await page.goto("/checkout");
  await page.getByLabel("Full name").fill(`Desk ${project}`);
  await page.getByLabel("Mobile number").fill(`0301 ${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`);
  await page.getByLabel("House number and street").fill("House 7, Street 9");
  await page.getByLabel("City or town").fill("Karachi");
  await page.getByRole("button", { name: /^Place order/ }).click();
  const code = (await page.getByText(/^Order ZV-\d{5,}$/).textContent())!.replace("Order ", "");

  // Staff sign in and find it waiting for confirmation.
  await signInWithPassword(page, project);
  await enterCode(page);
  await expect(page.getByRole("region", { name: "Orders needing attention" }).getByRole("link", { name: /^To confirm/ })).toBeVisible();
  // Parcels stuck with the courier, and sold-out bestsellers, lead to the lists to act on.
  await expect(page.getByRole("region", { name: "Orders needing attention" }).getByRole("link", { name: /^With the courier over 5 days/ })).toHaveAttribute("href", "/admin/orders?queue=transit");
  await expect(page.getByRole("region", { name: "Catalog" }).getByRole("link", { name: /^Bestsellers sold out/ })).toHaveAttribute("href", "/admin/products?status=LIVE&stock=out");
  await page.goto("/admin/orders?queue=confirm");
  await expect(page.getByRole("navigation", { name: "Order queues" }).getByRole("link", { name: /^To confirm/ })).toHaveAttribute("aria-current", "page");
  await page.getByRole("searchbox").fill(code);
  await page.getByRole("button", { name: "Find" }).click();
  await expect(page.getByRole("status").filter({ hasText: "1 order" })).toBeVisible();
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "staff-orders");
  await page.getByRole("link", { name: new RegExp(code) }).click();

  await expect(page.getByRole("heading", { level: 1, name: `Order ${code}` })).toBeVisible();
  await expect(page.getByText("Cash to collect")).toBeVisible();
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "staff-order");
  const orderUrl = page.url();
  const orderId = orderUrl.split("/").pop()!;

  const step = async (button: string, status: string) => {
    await page.getByRole("button", { name: button }).click();
    await expect(page.getByRole("status").filter({ hasText: `Moved to "${status}"` })).toBeVisible();
  };
  await step("Confirmed with the customer", "Confirmed");
  await step("Mark packed", "Packed");

  // Booking needs the tracking number.
  await page.getByRole("button", { name: "Booked with the courier" }).click();
  await expect(page.getByLabel("Tracking number")).toBeFocused();
  await page.getByLabel("Tracking number").fill(`E2E-${Date.now()}`);
  await step("Booked with the courier", "Booked");

  // The packing slip, without the customer's phone number.
  await page.goto(`/admin/print/slips?ids=${orderId}`);
  const slip = page.getByRole("article", { name: `Packing slip ${code}` });
  await expect(slip).toBeVisible();
  await expect(slip.getByText("Zara Hoops")).toBeVisible();
  await expect(slip.getByText(/^0301/)).toHaveCount(0);
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "staff-packing-slip");

  await page.goto(orderUrl);
  await step("Picked up by the courier", "In transit");
  await step("Mark delivered", "Delivered");
  await step("Cash received from the courier", "Cash received");
  await expect(page.getByText("Nothing left to do on this order.")).toBeVisible();
  await expect(page.getByRole("region", { name: "History" }).getByText(/^Cash received/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("records a courier payout: a report that does not add up is refused, then it settles the order", async ({ page }, testInfo) => {
  const errors = watchConsole(page);
  const project = testInfo.project.name;

  // A delivered order, booked with PostEx.
  await page.goto("/fashion/earrings/zara-hoops");
  await page.getByRole("button", { name: "Add to bag" }).first().click();
  await expect(page.getByRole("link", { name: "Bag, 1 item" })).toBeVisible();
  await page.goto("/checkout");
  await page.getByLabel("Full name").fill(`Payout ${project}`);
  await page.getByLabel("Mobile number").fill(`0302 ${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`);
  await page.getByLabel("House number and street").fill("House 3, Street 5");
  await page.getByLabel("City or town").fill("Lahore");
  await page.getByRole("button", { name: /^Place order/ }).click();
  const code = (await page.getByText(/^Order ZV-\d{5,}$/).textContent())!.replace("Order ", "");

  await signIn(page, project);
  await page.goto(`/admin/orders?queue=confirm&q=${code}`);
  await page.getByRole("link", { name: new RegExp(code) }).click();
  await expect(page.getByRole("heading", { level: 1, name: `Order ${code}` })).toBeVisible();
  const orderUrl = page.url();
  const step = async (button: string, status: string) => {
    await page.getByRole("button", { name: button }).click();
    await expect(page.getByRole("status").filter({ hasText: `Moved to "${status}"` })).toBeVisible();
  };
  await step("Confirmed with the customer", "Confirmed");
  await step("Mark packed", "Packed");
  const tracking = `PO-${project.toUpperCase()}-${Date.now()}`;
  await page.getByRole("button", { name: "Booked with the courier" }).click();
  await page.getByLabel("Tracking number").fill(tracking);
  await step("Booked with the courier", "Booked");
  await step("Mark delivered", "Delivered");

  // The payout: Rs 2,100 collected, Rs 180 fee. Rs 1,900 received does not add up.
  await page.getByRole("navigation", { name: "Dashboard" }).getByRole("link", { name: "Payouts" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Courier payouts" })).toBeVisible();
  await page.getByRole("link", { name: "Record a payout" }).click();
  await page.getByLabel("Payout reference").fill(`CPR-${project}-${Date.now()}`);
  await page.getByLabel("Amount received (Rs)").fill("1900");
  await page.getByLabel("Parcels in this payout").fill(`Tracking\tCOD\tFee\tTax\n${tracking}\t2100\t180\t0`);
  await page.getByRole("button", { name: "Check the report" }).click();
  await expect(page.getByText("The amount received is Rs 20 less than this.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save payout" })).toHaveCount(0);

  await page.getByLabel("Amount received (Rs)").fill("1920");
  await page.getByRole("button", { name: "Check the report" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Everything matches." })).toBeVisible();
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "admin-payout-check");
  await page.getByRole("button", { name: "Save payout" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Payout recorded." })).toBeVisible();
  await expect(page.getByRole("link", { name: code })).toBeVisible();
  await expectAccessible(page);

  await page.goto(orderUrl);
  await expect(page.getByText("Nothing left to do on this order.")).toBeVisible();
  await expect(page.getByRole("region", { name: "History" }).getByText(/^Courier payout CPR-/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("a customer finds their order, asks for a refund, and staff settle it with a private receipt", async ({ page, browser, playwright, baseURL }, testInfo) => {
  const errors = watchConsole(page);
  const project = testInfo.project.name;
  // Its own address for the per-address limits (next start keeps a forwarded-for header it is sent).
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.20.${project === "mobile" ? 1 : 2}.${Math.floor(Math.random() * 250)}` });

  // A shopper orders.
  const phone = `0302 ${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;
  await page.goto("/fashion/earrings/zara-hoops");
  await page.getByRole("button", { name: "Add to bag" }).first().click();
  await expect(page.getByRole("link", { name: "Bag, 1 item" })).toBeVisible();
  await page.goto("/checkout");
  await page.getByLabel("Full name").fill(`Refund ${project}`);
  await page.getByLabel("Mobile number").fill(phone);
  await page.getByLabel("House number and street").fill("House 3, Street 1");
  await page.getByLabel("City or town").fill("Lahore");
  await page.getByRole("button", { name: /^Place order/ }).click();
  const code = (await page.getByText(/^Order ZV-\d{5,}$/).textContent())!.replace("Order ", "");
  const orderLink = page.url().replace(/\?.*$/, "");

  // Track order: a wrong phone gets the same answer as an unknown order; the right one opens it.
  await page.goto("/track");
  await page.getByLabel("Order number").fill(code.toLowerCase());
  await page.getByLabel("Mobile number").fill("0300 0000000");
  await page.getByRole("button", { name: "Find my order" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "We could not find an order with that number" })).toBeVisible();
  await expect(page.getByLabel("Order number")).toHaveValue(code.toLowerCase());
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "track-order");
  await page.getByLabel("Mobile number").fill(phone.replace(" ", ""));
  await page.getByRole("button", { name: "Find my order" }).click();
  await expect(page.getByRole("heading", { level: 1, name: `Thank you, Refund` })).toBeVisible();
  await expect(page.getByRole("link", { name: "Bag, empty" })).toBeVisible(); // not cleared again, it was already empty
  // Not delivered yet: no exchanges.
  await expect(page.getByRole("link", { name: "Exchange or return a piece" })).toHaveCount(0);
  await page.goto(`${orderLink}/exchange`);
  await expect(page.getByText("Exchanges open once your order has been delivered.")).toBeVisible();

  // Staff deliver it.
  await signInWithPassword(page, project);
  await enterCode(page);
  await page.goto(`/admin/orders?queue=confirm&q=${code}`);
  await page.getByRole("link", { name: new RegExp(code) }).click();
  await expect(page.getByRole("heading", { level: 1, name: `Order ${code}` })).toBeVisible();
  const adminOrderUrl = page.url();
  const step = async (button: string, status: string) => {
    await page.getByRole("button", { name: button }).click();
    await expect(page.getByRole("status").filter({ hasText: `Moved to "${status}"` })).toBeVisible();
  };
  await step("Confirmed with the customer", "Confirmed");
  await step("Mark packed", "Packed");
  await page.getByLabel("Tracking number").fill(`E2E-${Date.now()}`);
  await step("Booked with the courier", "Booked");
  await step("Picked up by the courier", "In transit");
  await step("Mark delivered", "Delivered");

  // The customer asks for their money back.
  await page.goto(orderLink);
  await expect(page.getByRole("heading", { level: 1, name: "Delivered" })).toBeVisible();
  await page.getByRole("link", { name: "Exchange or return a piece" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Exchange or return" })).toBeVisible();
  await page.getByRole("button", { name: "Send request" }).click();
  await expect(page.getByText("Choose a reason.")).toBeVisible();
  await expect(page.getByText("Tell us the size or piece you would like instead.")).toBeVisible();
  await page.getByLabel("I changed my mind").check();
  await page.getByLabel("My money back").check();
  await expect(page.getByLabel("Which size or piece instead?")).toHaveCount(0);
  await expect(page.getByText("taken from your refund")).toBeVisible();
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "exchange-request");
  await page.getByRole("button", { name: "Send request" }).click();
  await expect(page).toHaveURL(/requested=1/);
  const section = page.getByRole("region", { name: "Exchanges and refunds" });
  await expect(section.getByText("We have your request.")).toBeVisible();
  await expect(section.getByRole("link", { name: "Exchange or return a piece" })).toHaveCount(0);
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "order-exchange-requested");
  // A second request while one is open is refused.
  await page.goto(`${orderLink}/exchange`);
  await expect(page.getByText("This order already has an exchange in progress.")).toBeVisible();

  // Staff see it, approve the pickup, receive it and log the refund with a receipt.
  await page.goto("/admin");
  await page.getByRole("link", { name: /^Exchange requests to decide/ }).click();
  await expect(page.getByRole("navigation", { name: "Exchange queues" }).getByRole("link", { name: /^To decide/ })).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: new RegExp(code) }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: `Refund on ${code}` })).toBeVisible();
  await expect(page.getByLabel("ZIVAN pays the delivery")).not.toBeChecked(); // changed mind: customer pays
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "staff-exchange");
  await page.getByLabel("Pickup tracking number").fill("bad tracking!");
  await page.getByRole("button", { name: "Approve and book pickup" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "tracking number" })).toBeVisible();
  await page.getByLabel("Pickup tracking number").fill(`RP-${Date.now()}`);
  await page.getByRole("button", { name: "Approve and book pickup" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Approved" })).toBeVisible();
  await page.getByRole("button", { name: "Mark received" }).click();
  await expect(page.getByRole("status").filter({ hasText: "back in stock" })).toBeVisible();

  const money = page.getByRole("region", { name: "Money" });
  await expect(money.getByText("Rs 1,600")).toBeVisible(); // Rs 1,850 less the Rs 250 delivery
  await expect(page.getByLabel("Amount sent (Rs)")).toHaveValue("1600");
  await page.getByLabel("Amount sent (Rs)").fill("1,700"); // under the piece's price, over what is owed
  await page.getByLabel("Transaction ID or reference").fill("TXN-123456");
  const receipt = await sharp({ create: { width: 400, height: 600, channels: 3, background: "#ffffff" } }).png().toBuffer();
  await page.getByLabel("Receipt (photo or screenshot)").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: receipt });
  await page.getByRole("button", { name: "Log the refund" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "more than is owed: at most Rs 1,600" })).toBeVisible();
  await page.getByLabel("Amount sent (Rs)").fill("1,600");
  await page.getByLabel("Receipt (photo or screenshot)").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not an image") });
  await page.getByRole("button", { name: "Log the refund" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "must be a photo or screenshot" })).toBeVisible();
  await page.getByLabel("Receipt (photo or screenshot)").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: receipt });
  await page.getByRole("button", { name: "Log the refund" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Refund logged" })).toBeVisible();
  await expect(page.getByText(/^Closed /)).toBeVisible();

  // The receipt: staff only, private, never cached, sandboxed.
  const proofHref = await page.getByRole("link", { name: "Open the receipt" }).getAttribute("href");
  const proof = await page.request.get(proofHref!);
  expect(proof.status()).toBe(200);
  expect(proof.headers()["content-type"]).toBe("image/webp");
  expect(proof.headers()["cache-control"]).toContain("no-store");
  expect(proof.headers()["content-security-policy"]).toContain("sandbox");
  const stranger = await playwright.request.newContext({ baseURL });
  expect((await stranger.get(proofHref!, { maxRedirects: 0 })).status()).toBe(401);
  // Staff pages stream, so the sign-in redirect can arrive inside a 200: none of the desk may be in it.
  const desk = await stranger.get("/admin/exchanges?queue=done", { maxRedirects: 0 });
  expect(await desk.text()).not.toContain(code);
  await stranger.dispose();

  // The order page links the request; the customer's page shows the refund.
  await page.goto(adminOrderUrl);
  await expect(page.getByRole("region", { name: "Exchanges" }).getByRole("link", { name: /^Refund · Done/ })).toBeVisible();
  const shopper = await browser.newPage();
  await shopper.goto(orderLink);
  await expect(shopper.getByText(/^Refunded Rs 1,600 on/)).toBeVisible();
  await shopper.close();
  expect(errors).toEqual([]);
});

test("reads sales, filters by period and line, and downloads safe CSV files", async ({ page, request }, testInfo) => {
  const errors = watchConsole(page);
  const project = testInfo.project.name;

  // Exports answer with a status, not a page, and reveal nothing before sign-in.
  for (const path of ["/admin/sales/export/sales", "/admin/sales/export/nope", "/admin/sales/export/__proto__"]) {
    expect((await request.get(path)).status()).toBe(401);
  }

  await signInWithPassword(page, project);
  await enterCode(page);
  await page.getByRole("navigation", { name: "Dashboard" }).getByRole("link", { name: "Sales", exact: true }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Sales" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Period" }).getByRole("link", { name: "Last 7 days" })).toHaveAttribute("aria-current", "true");
  const tiles = page.getByRole("list", { name: "Headline numbers" });
  await expect(tiles.getByRole("listitem")).toHaveCount(8);
  // The earlier test's order was placed today.
  await page.getByRole("navigation", { name: "Period" }).getByRole("link", { name: "Today" }).click();
  await expect(page).toHaveURL(/period=today/);
  await expect(page.getByRole("table", { name: "Bestsellers" }).getByRole("link", { name: "Zara Hoops" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Viewed a lot, rarely bought" })).toBeVisible();
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "staff-sales");
  // Wide tables scroll inside their box; the page itself never scrolls sideways.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  await page.getByRole("navigation", { name: "Line" }).getByRole("link", { name: "Silver" }).click();
  await expect(page).toHaveURL(/line=SILVER/);
  await expect(page.getByText(/Silver pieces only/)).toBeVisible();
  await expect(page.getByRole("table", { name: "Bestsellers" }).getByRole("link", { name: "Zara Hoops" })).toHaveCount(0);

  // A backwards range is explained, and the page still works.
  await page.goto("/admin/sales?period=custom&from=2026-03-10&to=2026-03-01");
  await expect(page.getByRole("alert").filter({ hasText: "Showing the last 7 days" })).toContainText("start date is after");
  await page.goto("/admin/sales?period=custom&from=not-a-day&to=2026-03-01&line=<script>");
  await expect(page.getByRole("alert").filter({ hasText: "Showing the last 7 days" })).toBeVisible();
  await expect(page.getByText("Both lines", { exact: false }).first()).toBeVisible();

  // Downloads carry the session; the file is CSV with a byte-order mark, never cached.
  const csv = await page.request.get("/admin/sales/export/products?period=today");
  expect(csv.status()).toBe(200);
  expect(csv.headers()["content-type"]).toBe("text/csv; charset=utf-8");
  expect(csv.headers()["content-disposition"]).toMatch(/^attachment; filename="zivan-products-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.csv"$/);
  expect(csv.headers()["cache-control"]).toContain("no-store");
  const body = await csv.text();
  expect(body.charCodeAt(0)).toBe(0xfeff);
  expect(body.split("\r\n")[0]).toBe("﻿Piece,Line,Sold,Sales (Rs),In stock,Sell-through (%),Cost (Rs),Margin (%)");
  expect(body).toMatch(/\r\nZara Hoops,Fashion,\d+,/);
  const unsold = await page.request.get("/admin/sales/export/viewed-unsold?period=30d");
  expect(unsold.status()).toBe(200);
  expect((await unsold.text()).split("\r\n")[0]).toBe("\ufeffPiece,Line,Visitors,Added to bag,Ordered,At the average,Missed");
  for (const report of ["sales", "lines", "categories", "restock", "never-sold", "cod-cities", "viewed"]) {
    expect((await page.request.get(`/admin/sales/export/${report}?period=30d&line=FASHION`)).status(), report).toBe(200);
  }
  expect((await page.request.get("/admin/sales/export/nope")).status()).toBe(404);
  expect((await page.request.get("/admin/sales/export/constructor")).status()).toBe(404);
  expect((await page.request.get("/admin/sales/export/sales?period=custom&from=2026-03-10&to=2026-03-01")).status()).toBe(400);
  expect(errors).toEqual([]);
});

test("makes a hand-picked collection, features it in the menu, switches it to a rule and deletes it", async ({ page }, testInfo) => {
  const errors = watchConsole(page);
  const project = testInfo.project.name;
  await page.goto("/admin/collections");
  await expect(page).toHaveURL(/\/admin\/sign-in$/);

  await signInWithPassword(page, project);
  await enterCode(page);
  await page.getByRole("navigation", { name: "Dashboard" }).getByRole("link", { name: "Collections", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Collections" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Bridal Silver" })).toBeVisible();
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "staff-collections");

  // The shop's own collections keep their address and cannot be deleted.
  await page.getByRole("link", { name: "Wedding", exact: true }).click();
  await expect(page.getByText("/collections/wedding (the shop's own pages use this address, so it stays)")).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete collection" })).toHaveCount(0);

  // A new hand-picked collection, featured under Silver.
  await page.goto("/admin/collections/new");
  const name = `E2E ${project} edit ${Date.now() % 100000}`;
  await page.getByLabel("Description").fill("Made by the end-to-end tests.");
  await page.getByRole("button", { name: "Create collection" }).click();
  await expect(page.getByText("Give the collection a name.")).toBeVisible();
  await expect(page.getByLabel("Description")).toHaveValue("Made by the end-to-end tests."); // a refused save keeps what was typed
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Feature in the shop menu").check();
  await page.getByLabel("Show under").selectOption("SILVER");
  await page.getByRole("button", { name: "Create collection" }).click();
  await expect(page.getByText("Collection created.")).toBeVisible();
  await expect(page.getByText("No pieces yet.")).toBeVisible();
  const editUrl = page.url();
  const slug = (await page.getByRole("link", { name: "View on the shop" }).getAttribute("href"))!;

  for (const piece of ["Halo Band", "Seher"]) {
    await page.getByRole("searchbox", { name: "Name or SKU" }).fill(piece);
    await page.getByRole("button", { name: "Find" }).click();
    await page.getByRole("group", { name: `Pieces matching ${piece}` }).getByRole("checkbox").first().check();
    await page.getByRole("button", { name: "Add ticked pieces" }).click();
    await expect(page.getByText("Added 1 piece.")).toBeVisible();
  }
  const list = page.getByRole("region", { name: /^Pieces, in the order/ }).getByRole("listitem");
  await expect(list).toHaveCount(2);
  await page.getByRole("button", { name: "Move Seher Pendant Necklace up" }).click();
  await expect(page.getByText("Order saved.")).toBeVisible();
  await expect(list.first()).toContainText("Seher Pendant Necklace");
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "staff-collection-edit");

  // The shop shows it at once, in this order, and the Silver menu offers it.
  await page.goto(slug);
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page.getByRole("heading", { level: 3 })).toHaveText(["Seher Pendant Necklace", "Halo Band Ring"]);
  // The menu's list is cached and refreshed in the background after an edit, so it may take a
  // reload or two to show the new collection.
  await expect(async () => {
    await page.reload();
    let menu = page.locator("header");
    if ((page.viewportSize()?.width ?? 0) >= 1024) {
      await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Silver" }).hover();
    } else {
      await page.getByRole("button", { name: "Open menu" }).click();
      menu = page.getByRole("dialog", { name: "Menu" });
      await menu.getByText("Silver Jewelry").click();
    }
    await expect(menu.getByRole("link", { name })).toHaveAttribute("href", slug, { timeout: 3_000 });
  }).toPass({ timeout: 30_000 });

  // Switched to a rule: Fashion pieces under Rs 2,000.
  await page.goto(editUrl);
  await page.getByRole("radio", { name: /By rule/ }).check();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("A rule needs at least one condition.")).toBeVisible();
  await page.getByLabel("Line", { exact: true }).selectOption("FASHION");
  await page.getByLabel("Under (Rs)").fill("2,000");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("heading", { name: /^Pieces this rule picks now \([1-9]/ })).toBeVisible();
  await expect(page.getByText("Fashion · Under Rs 2,000")).toBeVisible();
  await page.goto(slug);
  await expect(page.getByRole("heading", { level: 3, name: "Zara Hoops" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 3, name: "Halo Band Ring" })).toHaveCount(0);

  // Deleting needs the tick, and leaves the pieces in the shop.
  await page.goto(editUrl);
  await page.getByRole("button", { name: "Delete collection" }).click();
  await expect(page.getByText("Tick the box to confirm, then delete.")).toBeVisible();
  await page.getByLabel(`Yes, delete "${name}"`).check();
  await page.getByRole("button", { name: "Delete collection" }).click();
  await expect(page.getByText("Collection deleted. Its pieces are still in the shop.")).toBeVisible();
  // A prerendered collection page is regenerated on the first request after a change and may serve the
  // old copy that once (as product pages do, see the reviews test), so allow a few loads.
  await expect(async () => {
    await page.goto(slug);
    await expect(page.getByRole("heading", { name: "This piece has moved on" })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000, intervals: [1_000, 2_000, 3_000] });
  expect(errors).toEqual([]);
});

test("edits the home page: a refused save keeps what was typed, then upload, preview, publish and put back", async ({ page, request }, testInfo) => {
  const errors = watchConsole(page);
  const project = testInfo.project.name;
  await page.goto("/preview/home");
  await expect(page).toHaveURL(/\/admin\/sign-in$/); // the preview is for staff only
  await signIn(page, project);
  await page.getByRole("navigation", { name: "Dashboard" }).getByRole("link", { name: "Home page", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Home page" })).toBeVisible();

  // A refused save names the problem and keeps everything typed (no write happens).
  const stamp = `${project} ${Date.now() % 100000}`;
  await page.getByLabel("Small line above").first().fill(`E2E edit ${stamp}`);
  await page.getByLabel("Main button link").fill("https://evil.example");
  await page.getByLabel("Headline").fill("");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Please check the highlighted fields.")).toBeVisible();
  await expect(page.getByText("This is needed.")).toBeVisible();
  await expect(page.getByText(/use a page on this shop/i)).toBeVisible();
  await expect(page.getByLabel("Small line above").first()).toHaveValue(`E2E edit ${stamp}`);
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "admin-homepage");

  // Mobile and desktop share one home page and run at once: only one project changes it.
  test.skip(project !== "desktop", "The desktop run edits, publishes and restores the shared home page");

  await page.getByLabel("Headline").fill("Made to be worn,");
  await page.getByLabel("Main button link").fill("/gifts/eid");
  await page.getByLabel("Message 1").fill(`E2E notice ${stamp}`);
  const jpeg = await sharp({ create: { width: 1200, height: 1500, channels: 3, background: { r: 225, g: 222, b: 215 } } }).jpeg().toBuffer();
  await page.getByLabel("Upload photo").setInputFiles({ name: "hero.jpg", mimeType: "image/jpeg", buffer: jpeg });
  await expect(page.getByRole("img", { name: "The hero photo" })).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("Photo description").fill("E2E hero photo");
  // The Silver tile under the hero takes its own photo.
  await page.getByLabel("Upload Silver photo").setInputFiles({ name: "silver.jpg", mimeType: "image/jpeg", buffer: jpeg });
  await expect(page.getByRole("img", { name: "The Silver Jewelry tile photo" })).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("Silver photo description").fill("E2E silver tile");
  await page.getByLabel("Choose a video").setInputFiles({ name: "hero.mp4", mimeType: "video/mp4", buffer: await recordClip(page) });
  await expect(page.getByRole("status").filter({ hasText: "Video uploaded" })).toBeVisible({ timeout: 30_000 });
  await page.getByLabel("Row 3: collection").selectOption({ label: "Bridal Silver" });
  await page.getByLabel("Row 3: title").fill(`Bridal ${stamp}`);
  await page.getByRole("button", { name: "Save and preview" }).click();

  // The preview shows the draft; the shop does not yet.
  await expect(page).toHaveURL(/\/preview\/home$/);
  await expect(page.getByRole("region", { name: "Preview" })).toBeVisible();
  await expect(page.getByText(`E2E edit ${stamp}`)).toBeVisible();
  await expect(page.getByText(`E2E notice ${stamp}`)).toBeVisible();
  await expect(page.getByRole("img", { name: "E2E hero photo" })).toBeVisible();
  await expect(page.getByRole("img", { name: "E2E silver tile" })).toBeVisible();
  await expect(page.getByRole("heading", { name: `Bridal ${stamp}` })).toBeVisible();
  await attachScreenshot(page, testInfo, "home-preview");
  expect(await (await request.get("/")).text()).not.toContain(`E2E edit ${stamp}`);

  // Published from the preview: what goes live is the version just looked at.
  await page.getByRole("region", { name: "Preview" }).getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Published. Shoppers see the new home page now.")).toBeVisible();
  await expect(page.getByText("No draft.")).toBeVisible();

  // Live: the hero, the bar on every page, the new row. Pages that read data at request time still render.
  await page.goto("/");
  await expect(page.getByText(`E2E edit ${stamp}`)).toBeVisible();
  await expect(page.getByText(`E2E notice ${stamp}`)).toBeVisible();
  await expect(page.getByRole("link", { name: "Shop Silver" })).toHaveAttribute("href", "/gifts/eid");
  await expect(page.getByRole("img", { name: "E2E hero photo" })).toBeVisible();
  await expect(page.getByRole("img", { name: "E2E silver tile" })).toBeVisible();
  await expect(page.getByRole("heading", { name: `Bridal ${stamp}` })).toBeVisible();
  // On a computer the hero video plays silently over the photo, and can be paused.
  const heroVideo = page.locator("section video[autoplay]");
  await expect(heroVideo).toBeVisible();
  await expect.poll(() => heroVideo.evaluate((v: HTMLVideoElement) => !v.paused && v.muted && v.loop)).toBe(true);
  await page.getByRole("button", { name: "Pause the video" }).click();
  await expect(page.getByRole("button", { name: "Play the video" })).toBeVisible();
  expect(await heroVideo.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  await expectAccessible(page);
  // Phones, and anyone who asks for less motion, keep the photo and never load the video.
  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  await expect(page.getByRole("img", { name: "E2E hero photo" })).toBeVisible();
  await expect(page.locator("section video[autoplay]")).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(page.getByRole("img", { name: "E2E hero photo" })).toBeVisible();
  await expect(page.locator("section video[autoplay]")).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: null });
  for (const path of ["/gifts/eid", "/new", "/silver", "/collections/bridal-silver"]) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
    expect(await res.text(), path).toContain(`E2E notice ${stamp}`);
  }

  // Put the home page back as it was built.
  await page.goto("/admin/homepage");
  await page.getByLabel("Small line above").first().fill("The Silver Edit, 2026");
  await page.getByLabel("Main button link").fill("/silver");
  await page.getByLabel("Message 1").fill("Cash on delivery across Pakistan");
  await page.getByRole("button", { name: "Remove the video" }).click();
  await page.getByRole("button", { name: "Remove photo" }).click();
  await page.getByRole("button", { name: "Remove Silver photo" }).click();
  await page.getByLabel("Row 3: collection").selectOption("");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.")).toBeVisible();
  await page.getByRole("link", { name: "Preview and publish" }).click();
  await page.getByRole("region", { name: "Preview" }).getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Published. Shoppers see the new home page now.")).toBeVisible();
  await page.goto("/");
  await expect(page.getByText("The Silver Edit, 2026")).toBeVisible();
  await expect(page.getByText(`E2E notice ${stamp}`)).toHaveCount(0);
  await expect(page.locator("section video[autoplay]")).toHaveCount(0);
  await expect(page.getByRole("img", { name: "E2E silver tile" })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("edits pages with blocks: a refused save keeps everything, then a journal post is written, previewed, published and deleted", async ({ page, request }, testInfo) => {
  const errors = watchConsole(page);
  const project = testInfo.project.name;
  await page.goto("/preview/page/care");
  await expect(page).toHaveURL(/\/admin\/sign-in$/); // previews are for staff only
  await signIn(page, project);
  await page.getByRole("navigation", { name: "Dashboard" }).getByRole("link", { name: "Pages", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Pages" })).toBeVisible();

  // A content page opens with its built-in text as blocks. A refused save keeps what was typed (no write).
  await page.getByRole("link", { name: /Care guide/ }).click();
  await expect(page.getByLabel("Block 1: heading")).toHaveValue("Every piece");
  await page.getByLabel("Introduction").fill(`E2E kept ${project}`);
  await page.getByLabel("Block 1: heading").fill("");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Please check the highlighted fields.")).toBeVisible();
  await expect(page.getByText(/This is empty/)).toBeVisible();
  await expect(page.getByLabel("Introduction")).toHaveValue(`E2E kept ${project}`);
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "admin-page-editor");

  // Mobile and desktop share the pages and run at once: only one project changes them.
  test.skip(project !== "desktop", "The desktop run writes, publishes and deletes");

  const stamp = `${Date.now() % 100000}`;
  await page.goto("/admin/pages/new");
  await page.getByLabel("Title").fill(`E2E post ${stamp}`);
  await page.getByRole("button", { name: "Create post" }).click();
  await expect(page.getByText("Post created.")).toBeVisible();
  const slug = `e2e-post-${stamp}`;
  await expect(page).toHaveURL(new RegExp(`/admin/pages/${slug}\\?created=1$`));

  await page.getByRole("button", { name: "Paragraph", exact: true }).click();
  await expect(page.getByLabel("Block 1: paragraph")).toBeFocused();
  await page.getByLabel("Block 1: paragraph").fill("Delivery is **{delivery_fee}**. Read [our shipping page](/shipping).");
  await page.getByRole("button", { name: "List", exact: true }).click();
  await page.getByLabel("Block 2: list items, one per line").fill("Polish gently\nKeep it dry");
  await page.getByRole("button", { name: "Heading", exact: true }).click();
  await page.getByLabel("Block 3: heading").fill("[Click](javascript:alert(1))");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText(/Links must be a page on this shop/)).toBeVisible();
  await expect(page.getByLabel("Block 1: paragraph")).toHaveValue(/delivery_fee/);
  await page.getByRole("button", { name: "Remove block 3" }).click();
  await page.getByRole("button", { name: "Move block 2 up" }).click();
  await expect(page.getByLabel("Block 1: list items, one per line")).toHaveValue("Polish gently\nKeep it dry");

  const jpeg = await sharp({ create: { width: 1600, height: 1000, channels: 3, background: { r: 230, g: 226, b: 218 } } }).jpeg().toBuffer();
  await page.getByLabel("Upload cover photo").setInputFiles({ name: "cover.jpg", mimeType: "image/jpeg", buffer: jpeg });
  await expect(page.getByRole("img", { name: "The cover photo" })).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("Cover photo description").fill("E2E cover");
  await page.getByRole("button", { name: "Save and preview" }).click();

  // The preview shows the draft with live numbers; the shop does not have it yet.
  await expect(page).toHaveURL(new RegExp(`/preview/page/${slug}$`));
  await expect(page.getByRole("region", { name: "Preview" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: `E2E post ${stamp}` })).toBeVisible();
  await expect(page.getByText("Delivery is Rs 250.")).toBeVisible();
  await expect(page.getByRole("link", { name: "our shipping page" })).toHaveAttribute("href", "/shipping");
  await expect(page.getByRole("img", { name: "E2E cover" })).toBeVisible();
  expect(await (await request.get("/journal")).text()).not.toContain(`E2E post ${stamp}`);

  await page.getByRole("region", { name: "Preview" }).getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Published. Shoppers see the new version now.")).toBeVisible();

  await page.goto("/journal");
  await page.getByRole("link", { name: new RegExp(`E2E post ${stamp}`) }).click();
  await expect(page).toHaveURL(new RegExp(`/journal/${slug}$`));
  await expect(page.getByRole("heading", { level: 1, name: `E2E post ${stamp}` })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Keep it dry" })).toBeVisible();
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "journal-post");

  // Delete it: gone from the journal.
  await page.goto(`/admin/pages/${slug}`);
  await page.getByLabel("Yes, delete this post and its photos").check();
  await page.getByRole("button", { name: "Delete post" }).click();
  await expect(page.getByText("Post deleted.")).toBeVisible();
  expect(await (await request.get("/journal")).text()).not.toContain(`E2E post ${stamp}`);
  expect(errors).toEqual([]);
});

test("settings: refused saves keep what was typed; a delivery zone reaches checkout and WhatsApp messages reach the order page", async ({ page }, testInfo) => {
  const errors = watchConsole(page);
  const project = testInfo.project.name;
  await signIn(page, project);
  await page.getByRole("navigation", { name: "Dashboard" }).getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("link", { name: "Shop info" })).toHaveAttribute("aria-current", "page");

  // Shop info: what is not a mobile number or an email is refused, and nothing typed is lost (no write).
  await page.getByLabel("WhatsApp number").fill("12345");
  await page.getByLabel("Email").fill("not an email");
  await page.getByLabel("When you reply").fill(`kept ${project}`);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Please check the highlighted fields." })).toBeVisible();
  await expect(page.getByLabel("WhatsApp number")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Email")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("When you reply")).toHaveValue(`kept ${project}`);
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "admin-settings-shop");

  // Delivery: a typo in money is refused against its own box.
  await page.getByRole("link", { name: "Delivery", exact: true }).click();
  await expect(page.getByLabel("Delivery fee (Rs)")).toHaveValue("250");
  await page.getByLabel("Delivery fee (Rs)").fill("two fifty");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByLabel("Delivery fee (Rs)")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Delivery fee (Rs)")).toHaveValue("two fifty");

  // Cash on delivery rules: a typo in money is refused against its own box, and nothing is saved.
  await page.getByRole("link", { name: "Cash on delivery" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Advance delivery fee" })).toBeVisible();
  await page.getByLabel("Advance (Rs)").fill("lots");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByLabel("Advance (Rs)")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Advance (Rs)")).toHaveValue("lots");
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "admin-settings-cod");

  // WhatsApp messages: only the listed words can go in curly brackets; the preview fills them in.
  await page.getByRole("link", { name: "WhatsApp messages" }).click();
  const confirm = page.getByLabel("Confirm the order: message");
  await confirm.fill("Hello {name}, your total is {price}.");
  await expect(page.getByText("Hello Ayesha, your total is {price}.")).toBeVisible();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(confirm).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText(/Only these can go in curly brackets/)).toBeVisible();
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "admin-settings-messages");

  if (project !== "desktop") {
    expect(errors).toEqual([]);
    return; // The saves below change the shop for everyone, so one project makes them.
  }

  // A zone for one far city: same fee (other tests read the fee), its own delivery time. A city in two zones is refused.
  // Opened afresh: going back to a page keeps what was typed there, refused fee included.
  await page.goto("/admin/settings/delivery");
  await page.getByRole("button", { name: "Add a zone" }).click();
  await page.getByLabel("Zone 1: name").fill("E2E far north");
  await page.getByLabel("Zone 1: cities").fill("skardu");
  await page.getByLabel("Zone 1: fee (Rs)").fill("250");
  await page.getByRole("group", { name: "Zone 1: working days" }).getByLabel("From").fill("4");
  await page.getByRole("group", { name: "Zone 1: working days" }).getByLabel("To").fill("7");
  await page.getByRole("button", { name: "Add a zone" }).click();
  await page.getByLabel("Zone 2: name").fill("E2E twice");
  await page.getByLabel("Zone 2: cities").fill("Skardu");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Skardu is already in E2E far north.")).toBeVisible();
  await page.getByRole("button", { name: "Remove zone 2, E2E twice" }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved. Checkout and the shipping page use the new fees now." })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel("Zone 1: cities")).toHaveValue("Skardu"); // stored with its known spelling
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "admin-settings-delivery");

  // Messages: a marked confirmation, saved.
  const stamp = Date.now();
  await page.goto("/admin/settings/messages");
  // Typed once the form is ready: the preview follows the words only after the page has loaded its script.
  const message = `Hello {name}, please confirm {order} for {city}. E2E ${stamp}`;
  await expect(async () => {
    await page.getByLabel("Confirm the order: message").fill(message);
    await expect(page.getByText(new RegExp(`^Hello Ayesha, please confirm .+ E2E ${stamp}$`))).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await expect(page.getByLabel("Confirm the order: message")).toHaveValue(message);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved. Order pages use the new words now." })).toBeVisible({ timeout: 20_000 });

  // A shopper in Skardu sees the zone's delivery time as they type the city.
  await page.goto("/fashion/earrings/zara-hoops");
  await page.getByRole("button", { name: "Add to bag" }).first().click();
  await expect(page.getByRole("link", { name: "Bag, 1 item" })).toBeVisible();
  await page.goto("/checkout");
  await page.getByLabel("Full name").fill("Zone Shopper");
  await page.getByLabel("Mobile number").fill(`0302 ${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`);
  await page.getByLabel("House number and street").fill("House 3, Street 8");
  await page.getByLabel("City or town").fill("skardu");
  const summary = page.getByRole("complementary", { name: "Order summary" });
  await expect(summary.getByText("Delivery to Skardu")).toBeVisible();
  await expect(summary.getByText("Usually 4 to 7 working days to Skardu.")).toBeVisible();
  await page.getByRole("button", { name: "Place order, Rs 2,100" }).click();
  const code = (await page.getByText(/^Order ZV-\d{5,}$/).textContent({ timeout: 25_000 }))!.replace("Order ", "");

  // Staff open the order: the confirmation message is filled in for this customer.
  await page.goto(`/admin/orders?queue=confirm&q=${code}`);
  await page.getByRole("link", { name: new RegExp(code) }).click();
  await page.getByText("Message on WhatsApp").click();
  const link = page.getByRole("link", { name: "Confirm the order (opens WhatsApp)" });
  const href = new URL((await link.getAttribute("href"))!);
  expect(href.origin).toBe("https://wa.me");
  expect(href.searchParams.get("text")).toBe(`Hello Zone, please confirm ${code} for Skardu. E2E ${stamp}`);
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");

  // Put both back.
  await page.goto("/admin/settings/messages");
  await page.getByRole("button", { name: "Put back the suggested words" }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible({ timeout: 20_000 });
  await page.goto("/admin/settings/delivery");
  await page.getByRole("button", { name: "Remove zone 1, E2E far north" }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("No zones: every city pays the fee above.")).toBeVisible({ timeout: 20_000 });
  expect(errors).toEqual([]);
});

test("discounts: a refused save keeps what was typed; a code is applied at checkout, used once, then archived", async ({ page }, testInfo) => {
  const errors = watchConsole(page);
  const project = testInfo.project.name;
  await signIn(page, project);
  await page.getByRole("navigation", { name: "Dashboard" }).getByRole("link", { name: "Discounts", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Discounts" })).toBeVisible();
  await page.getByRole("link", { name: "New discount" }).click();

  // Refused: no code, a percentage over the limit, an end before the start. Nothing typed is lost.
  await page.getByLabel("Name").fill(`E2E kept ${project}`);
  await page.getByRole("textbox", { name: "Percentage off" }).fill("95");
  await page.getByLabel("Starts (Pakistan time)").fill("2030-01-02T10:00");
  await page.getByLabel("Ends (Pakistan time)").fill("2030-01-01T10:00");
  await page.getByRole("button", { name: "Create discount" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Please check the highlighted fields." })).toBeVisible();
  await expect(page.getByLabel("Code", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("Code", { exact: true }).fill("e2e-x");
  await page.getByRole("button", { name: "Create discount" }).click();
  await expect(page.getByRole("textbox", { name: "Percentage off" })).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Enter a percentage from 0.01 to 90%.")).toBeVisible();
  await expect(page.getByLabel("Ends (Pakistan time)")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Name")).toHaveValue(`E2E kept ${project}`);
  // An automatic sale has no code or per-customer limits to fill in.
  await page.getByRole("radio", { name: /^Automatic sale/ }).check();
  await expect(page.getByLabel("Code", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Once per customer")).toHaveCount(0);
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "admin-discount-refused");

  // A shopper's typo is refused at checkout without changing the total (no write, so both projects).
  await page.goto("/fashion/earrings/zara-hoops");
  await page.getByRole("button", { name: "Add to bag" }).first().click();
  await expect(page.getByRole("link", { name: /^Bag, \d+ items?$/ })).toBeVisible();
  await page.goto("/checkout");
  const summary = page.getByRole("complementary", { name: "Order summary" });
  await summary.getByLabel("Discount code").fill("nope-123");
  await summary.getByRole("button", { name: "Apply" }).click();
  await expect(summary.getByText("We do not recognise that code. Check it and try again.")).toBeVisible();
  await expect(summary.getByLabel("Discount code")).toHaveAttribute("aria-invalid", "true");
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "checkout-code-refused");

  if (project !== "desktop") {
    expect(errors).toEqual([]);
    return; // The code below is real and used once, so one project makes it.
  }

  // A code for 20% off, one order in all.
  const code = `E2E${String(Date.now()).slice(-8)}`;
  await page.goto("/admin/discounts/new");
  await page.getByLabel("Name").fill(`E2E twenty ${code}`);
  await page.getByLabel("Code", { exact: true }).fill(code.toLowerCase());
  await page.getByRole("textbox", { name: "Percentage off" }).fill("20");
  await page.getByLabel("Number of orders").fill("1");
  await page.getByLabel("Once per customer").check();
  await page.getByRole("button", { name: "Create discount" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Discount created." })).toBeVisible({ timeout: 20_000 });
  // Next keeps the page just left mounted but hidden, with its own Code box: look at the shown one.
  await expect(page.getByLabel("Code", { exact: true }).filter({ visible: true })).toHaveValue(code); // stored upper case
  await attachScreenshot(page, testInfo, "admin-discount-created");

  // The shopper applies it: the summary shows the saving and the button the new total.
  await page.goto("/checkout");
  await page.getByLabel("Full name").fill("Code Shopper");
  await page.getByLabel("Mobile number").fill(`0303 ${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`);
  await page.getByLabel("House number and street").fill("House 5, Street 9");
  await page.getByLabel("City or town").fill("Lahore");
  await summary.getByLabel("Discount code").fill(code.toLowerCase());
  await summary.getByRole("button", { name: "Apply" }).click();
  await expect(summary.getByText(`E2E twenty ${code}`, { exact: true })).toBeVisible();
  await expect(summary.getByText("−Rs 370")).toBeVisible();
  await expect(summary.getByRole("button", { name: `Remove code ${code}` })).toBeVisible();
  await attachScreenshot(page, testInfo, "checkout-code-applied");
  await page.getByRole("button", { name: "Place order, Rs 1,730" }).click();
  const number = (await page.getByText(/^Order ZV-\d{5,}$/).textContent({ timeout: 25_000 }))!.replace("Order ", "");
  // On the order's own summary (the checkout can still be on its way out of the page for a moment).
  const ordered = page.getByRole("region", { name: "What you ordered" });
  await expect(ordered.getByText(`E2E twenty ${code}`, { exact: true })).toBeVisible();
  await expect(ordered.getByText("−Rs 370")).toBeVisible();

  // Used up: the next shopper is told so, and the total stays as it was.
  await page.goto("/fashion/earrings/zara-hoops");
  await page.getByRole("button", { name: "Add to bag" }).first().click();
  await page.goto("/checkout");
  await summary.getByLabel("Discount code").fill(code);
  await summary.getByRole("button", { name: "Apply" }).click();
  await expect(summary.getByText("This code has been used up.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Place order, Rs 2,100" })).toBeVisible();

  // Staff see the code on the order, and the use on the discount; then archive it.
  await page.goto(`/admin/orders?q=${number}`);
  await page.getByRole("link", { name: new RegExp(number) }).click();
  await expect(page.getByText(`E2E twenty ${code}, code ${code}`)).toBeVisible();
  await page.goto("/admin/discounts");
  await expect(page.getByText(code, { exact: true })).toBeVisible();
  // This run's discount only: a retried run can leave an earlier one behind.
  await expect(page.getByRole("listitem").filter({ hasText: code }).getByText("1 order of 1 · Rs 370 saved")).toBeVisible();
  await page.getByRole("link", { name: `E2E twenty ${code}` }).click();
  await expect(page.getByLabel("Code", { exact: true }).filter({ visible: true })).toHaveCount(0); // used: the code is shown, not editable
  await expect(page.getByRole("button", { name: "Delete" })).toHaveCount(0);
  await page.getByRole("button", { name: "Archive" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Archived. Checkout no longer uses it." })).toBeVisible({ timeout: 20_000 });
  await expectAccessible(page);
  expect(errors).toEqual([]);
});

test("customers: a shopper's order appears with their figures, staff tag them, and data requests are guarded", async ({ page, request }, testInfo) => {
  const errors = watchConsole(page);
  const project = testInfo.project.name;
  // Downloads answer with a status and reveal nothing before sign-in.
  for (const path of ["/admin/customers/export", "/admin/customers/cl0000000000000000000000/data"]) {
    expect((await request.get(path)).status(), path).toBe(401);
  }

  // A shopper orders: they become a customer.
  const name = `Cust ${project} ${Math.random().toString(36).slice(2, 7)}`;
  const mobile = `0304 ${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;
  await page.goto("/fashion/earrings/zara-hoops");
  await page.getByRole("button", { name: "Add to bag" }).first().click();
  await page.goto("/checkout");
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Mobile number").fill(mobile);
  await page.getByLabel("House number and street").fill("House 5, Street 9");
  await page.getByLabel("City or town").fill("Multan");
  await page.getByRole("button", { name: /^Place order/ }).click();
  const number = (await page.getByText(/^Order ZV-\d{5,}$/).textContent({ timeout: 25_000 }))!.replace("Order ", "");

  await signIn(page, project);
  await page.getByRole("navigation", { name: "Dashboard" }).getByRole("link", { name: "Customers", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Customers" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Which customers" }).getByRole("link", { name: /^All/ })).toHaveAttribute("aria-current", "page");
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "admin-customers");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  // Found by the number as shoppers write it; the row shows the order and the city.
  await page.getByRole("searchbox", { name: "Name, phone or email" }).fill(mobile);
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page.getByRole("status").filter({ hasText: /customers?$/ })).toHaveText("1 customer");
  const row = page.getByRole("link", { name: new RegExp(name) });
  await expect(row).toContainText(`${mobile} · Multan`);
  await expect(row).toContainText("1 order");
  await expect(row).toContainText("No finished orders");
  await row.click();

  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(number) })).toBeVisible();
  await expect(page.getByText("0 delivered · 1 on the way")).toBeVisible();
  await expect(page.getByRole("link", { name: mobile })).toHaveAttribute("href", /^tel:\+923/);

  // A shop tag is refused and what was typed stays; a staff tag saves and filters the list.
  const tags = page.getByLabel("Your tags");
  await tags.fill("Wholesale, VIP");
  await page.getByRole("button", { name: "Save tags" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "worked out by the shop" })).toBeVisible();
  await expect(tags).toHaveValue("Wholesale, VIP");
  await tags.fill(`Wholesale ${project}`);
  await page.getByRole("button", { name: "Save tags" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Tags saved." })).toBeVisible({ timeout: 20_000 });
  await page.reload();
  await expect(page.getByLabel("Your tags")).toHaveValue(`Wholesale ${project}`);
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "admin-customer");

  // Data requests (the e2e staff are Owners): a copy of their data, and no erasing while an order is on the way.
  const id = page.url().split("/").pop()!;
  const data = await page.request.get(`/admin/customers/${id}/data`);
  expect(data.status()).toBe(200);
  expect(data.headers()["content-disposition"]).toBe(`attachment; filename="zivan-customer-data-${id}.json"`);
  expect(data.headers()["cache-control"]).toContain("no-store");
  const json = await data.json();
  expect(json.customer.name).toBe(name);
  expect(json.customer.orders).toHaveLength(1);
  expect((await page.request.get("/admin/customers/not-an-id/data")).status()).toBe(404);

  await page.getByText("Erase personal details…").click();
  await page.getByLabel("Type their mobile number to confirm").fill(mobile);
  const erase = page.getByRole("button", { name: "Erase personal details" });
  await expect(erase).toBeDisabled();
  await page.getByLabel(/The customer asked for this/).check();
  await erase.click();
  await expect(page.getByRole("alert").filter({ hasText: "still on the way" })).toBeVisible();
  await expect(page.getByLabel("Type their mobile number to confirm")).toHaveValue(mobile);

  // The full list as CSV: the shopper is in it, with the number as text.
  const csv = await page.request.get("/admin/customers/export");
  expect(csv.status()).toBe(200);
  expect(csv.headers()["content-type"]).toBe("text/csv; charset=utf-8");
  const body = await csv.text();
  expect(body.split("\r\n")[0]).toBe("﻿Name,Mobile,City,Orders,Delivered,Refused,Cancelled,On the way,Delivered (%),Spent (Rs),Last order,Customer since,Tags,Cash on delivery");
  expect(body).toContain(`${name},${mobile},Multan,1,0,0,0,1,,0,`);

  // The tag filter finds them; the order page links back to the customer.
  await page.goto(`/admin/customers?tag=${encodeURIComponent(`Wholesale ${project}`)}`);
  await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible();
  await page.goto(`/admin/orders?q=${number}`);
  await page.getByRole("link", { name: new RegExp(number) }).click();
  await page.getByRole("link", { name: "Customer page" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  expect(errors).toEqual([]);
});

test("reviews: a customer reviews a delivered piece with a photo; staff publish, reply and hide it", async ({ page }, testInfo) => {
  const errors = watchConsole(page);
  const project = testInfo.project.name;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.30.${project === "mobile" ? 1 : 2}.${Math.floor(Math.random() * 250)}` });
  await page.goto("/admin/reviews");
  await expect(page).toHaveURL(/\/admin\/sign-in$/);

  // A shopper orders; nothing to review before delivery.
  const words = `Lovely shine ${project} ${Math.random().toString(36).slice(2, 8)}`;
  await page.goto("/fashion/earrings/zara-hoops");
  await page.getByRole("button", { name: "Add to bag" }).first().click();
  await expect(page.getByRole("link", { name: "Bag, 1 item" })).toBeVisible();
  await page.goto("/checkout");
  await page.getByLabel("Full name").fill(`Sana ${project} Review`);
  await page.getByLabel("Mobile number").fill(`0305 ${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`);
  await page.getByLabel("House number and street").fill("House 8, Street 2");
  await page.getByLabel("City or town").fill("Faisalabad");
  await page.getByRole("button", { name: /^Place order/ }).click();
  const code = (await page.getByText(/^Order ZV-\d{5,}$/).textContent({ timeout: 25_000 }))!.replace("Order ", "");
  const orderLink = page.url().replace(/\?.*$/, "");
  await expect(page.getByRole("region", { name: "Review your pieces" })).toHaveCount(0);

  // Staff deliver it.
  await signIn(page, project);
  await page.goto(`/admin/orders?queue=confirm&q=${code}`);
  await page.getByRole("link", { name: new RegExp(code) }).click();
  await expect(page.getByRole("heading", { level: 1, name: `Order ${code}` })).toBeVisible();
  const step = async (button: string, status: string) => {
    await page.getByRole("button", { name: button }).click();
    await expect(page.getByRole("status").filter({ hasText: `Moved to "${status}"` })).toBeVisible();
  };
  await step("Confirmed with the customer", "Confirmed");
  await step("Mark packed", "Packed");
  await page.getByLabel("Tracking number").fill(`E2E-R-${Date.now()}`);
  await step("Booked with the courier", "Booked");
  await step("Picked up by the courier", "In transit");
  await step("Mark delivered", "Delivered");

  // The customer reviews it from their order page.
  await page.goto(orderLink);
  const section = page.getByRole("region", { name: "Review your pieces" });
  await section.getByRole("link", { name: "Write a review of Zara Hoops" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Review your piece" })).toBeVisible();

  // Refusals keep what was typed and say what to fix.
  await page.getByRole("button", { name: "Send review" }).click();
  await expect(page.getByText("Choose from 1 to 5 stars.")).toBeVisible();
  await expect(page.getByText("Tell us a little more: at least 10 characters.")).toBeVisible();
  await page.getByLabel("Your review").fill(`${words}. Cheaper at fakegold.pk`);
  await page.getByRole("radio", { name: /^4 stars/ }).check();
  await expect(page.getByText("Very good", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Send review" }).click();
  await expect(page.getByText("Links are not allowed in reviews.")).toBeVisible();
  await expect(page.getByRole("radio", { name: /^4 stars/ })).toBeChecked();
  await expect(page.getByLabel("Your review")).toHaveValue(`${words}. Cheaper at fakegold.pk`);

  // A file that is not a photo is refused; a photo shows a preview that can be removed.
  const photos = page.locator('input[type="file"][name="photos"]');
  await photos.setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not a photo") });
  await expect(page.getByText("notes.txt is not a photo.")).toBeVisible();
  const photo = await sharp({ create: { width: 900, height: 900, channels: 3, background: "#c9b48a" } }).jpeg().toBuffer();
  await photos.setInputFiles({ name: "worn.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(page.getByRole("img", { name: "Photo 1 you added" })).toBeVisible();
  await page.getByLabel("Title (optional)").fill("Everyday favourite");
  await page.getByLabel("Your review").fill(`${words}. Light, bright and comfortable all day.`);
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "review-form");
  await page.getByRole("button", { name: "Send review" }).click();
  await expect(page).toHaveURL(/reviewed=1/, { timeout: 25_000 });
  await expect(page.getByRole("status").filter({ hasText: "Thank you for your review." })).toBeVisible();
  await expect(section.getByText("Thank you, we are checking it")).toBeVisible();
  await expect(section.getByRole("link", { name: /^Write a review/ })).toHaveCount(0);
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "order-reviewed");

  // Not on the shop until staff publish it.
  await page.goto("/fashion/earrings/zara-hoops");
  await expect(page.getByText(words, { exact: false })).toHaveCount(0);

  // Staff find it waiting, publish it and reply.
  await page.goto("/admin");
  await page.getByRole("link", { name: /^Reviews waiting/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Reviews" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Which reviews" }).getByRole("link", { name: /^Waiting/ })).toHaveAttribute("aria-current", "page");
  const card = page.getByRole("listitem").filter({ hasText: words }).filter({ has: page.getByRole("heading", { name: "Zara Hoops" }) });
  await expect(card).toContainText("Everyday favourite");
  await expect(card).toContainText(`Order ${code}`);
  await expect(card.getByRole("img", { name: /^Customer photo 1/ })).toBeVisible();
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "admin-reviews");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await card.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Published." })).toBeVisible({ timeout: 20_000 });

  await page.goto("/admin/reviews?queue=published");
  const published = page.getByRole("listitem").filter({ hasText: words }).filter({ has: page.getByRole("heading", { name: "Zara Hoops" }) });
  await published.getByText("Reply", { exact: true }).click();
  await published.getByLabel("Public reply from the shop").fill(`Thank you, Sana! ${project}`);
  await published.getByRole("button", { name: "Save reply" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Reply saved." })).toBeVisible({ timeout: 20_000 });

  // On the shop: the review, its photo and the reply, first in the list.
  // A prerendered product page is regenerated on the first request after a change and may serve the
  // old copy that once (the probe showed one load), so allow a few loads.
  const onShop = async (shown: boolean) => {
    await expect(async () => {
      await page.goto("/fashion/earrings/zara-hoops");
      expect(await page.getByText(words, { exact: false }).count()).toBe(shown ? 1 : 0);
    }).toPass({ timeout: 30_000, intervals: [1_000, 2_000, 3_000] });
  };
  await onShop(true);
  const latest = page.getByRole("list", { name: "Latest reviews" }).getByRole("listitem").filter({ hasText: words });
  await expect(latest).toBeVisible();
  await expect(latest).toContainText("Everyday favourite");
  await expect(latest).toContainText("Verified buyer");
  await expect(latest).toContainText(`Thank you, Sana! ${project}`);
  await expect(latest.getByRole("img", { name: /^Photo 1 from Sana R\.'s review/ })).toBeVisible();
  await expect(page.getByText("Reviews by star rating").or(page.getByLabel("Reviews by star rating"))).toBeVisible();
  await latest.scrollIntoViewIfNeeded();
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "product-reviews");

  // Hidden again (so the demo piece's rating stays as seeded), it leaves the shop.
  await page.goto("/admin/reviews?queue=published");
  await page.getByRole("listitem").filter({ hasText: words }).filter({ has: page.getByRole("heading", { name: "Zara Hoops" }) }).getByRole("button", { name: "Hide" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Hidden from the shop." })).toBeVisible({ timeout: 20_000 });
  await onShop(false);
  await expect(page.getByRole("heading", { level: 2, name: /out of 5$/ })).toBeVisible();

  // The customer's link now says it is not shown, and cannot be used to review again.
  await page.goto(orderLink);
  await expect(page.getByRole("region", { name: "Review your pieces" }).getByText("Not shown on the shop")).toBeVisible();
  expect(errors).toEqual([]);
});

test("products list: quick edit of price and stock, and bulk actions on the pieces ticked", async ({ page }, testInfo) => {
  const errors = watchConsole(page);
  const project = testInfo.project.name;
  await signIn(page, project);

  // A draft of its own, so the shared catalog is not touched.
  await page.goto("/admin/products/new");
  const name = `E2E ${project} bulk ${Date.now()}`;
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Line").selectOption("FASHION");
  await page.getByLabel("Category").selectOption({ label: "Anklets" });
  await page.getByLabel("Price (Rs)").fill("2,450");
  await page.getByLabel("Stock", { exact: true }).fill("4");
  await page.getByRole("button", { name: "Save as draft" }).click();
  await expect(page).toHaveURL(/\/admin\/products\/\w+\?created=1$/, { timeout: 25_000 });

  await page.goto(`/admin/products?q=${encodeURIComponent(name)}`);
  const row = page.getByRole("listitem").filter({ has: page.getByRole("link", { name, exact: true }) });
  await expect(row).toContainText("Rs 2,450");

  // Quick edit: a refused number keeps what was typed and says which box.
  await row.getByRole("button", { name: `Price & stock of ${name}` }).click();
  const quick = page.getByRole("form", { name: `Price and stock of ${name}` });
  await quick.getByLabel(/^Price \(Rs\)/).fill("2,000");
  await quick.getByLabel(/^Stock of/).fill("-3");
  await quick.getByRole("button", { name: "Save" }).click();
  await expect(quick.getByLabel(/^Stock of/)).toHaveAttribute("aria-invalid", "true");
  await expect(quick.getByLabel(/^Price \(Rs\)/)).toHaveValue("2,000");
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "admin-products-quick-edit");
  await quick.getByLabel(/^Stock of/).fill("6");
  await quick.getByRole("button", { name: "Save" }).click();
  await expect(quick).toHaveCount(0, { timeout: 20_000 });
  await expect(row).toContainText("Rs 2,000");
  await expect(row).toContainText("6 in stock");

  // Bulk: not ready to go live (no photo), and the reason is given.
  await row.getByRole("checkbox", { name: `Select ${name}` }).check();
  const bar = page.getByRole("form", { name: "Change the pieces ticked" });
  await expect(bar).toContainText("1 piece ticked");
  await bar.getByLabel("Action").selectOption("publish");
  await expect(bar.getByRole("button", { name: "Apply" })).toBeEnabled();
  await page.waitForFunction(() => document.getAnimations().length === 0); // Apply fades in from disabled
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "admin-products-bulk");
  await bar.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Not changed: ${name} (add a photo first)` })).toBeVisible({ timeout: 20_000 });

  // Mark down by 20%: Rs 2,000 becomes Rs 1,600 with the old price kept; then back.
  await row.getByRole("checkbox", { name: `Select ${name}` }).check();
  await bar.getByLabel("Action").selectOption("markdown");
  await bar.getByLabel("Percent off").fill("20");
  await bar.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByRole("status").filter({ hasText: "1 piece marked down." })).toBeVisible({ timeout: 20_000 });
  await expect(row).toContainText("Rs 1,600");
  await expect(row).toContainText("Marked down");
  await row.getByRole("checkbox", { name: `Select ${name}` }).check();
  await bar.getByLabel("Action").selectOption("endMarkdown");
  await bar.getByRole("button", { name: "Apply" }).click();
  await expect(row).toContainText("Rs 2,000", { timeout: 20_000 });
  await expect(row).not.toContainText("Marked down");

  // Archive: it leaves the list, and shows under Archived.
  await row.getByRole("checkbox", { name: `Select ${name}` }).check();
  await bar.getByLabel("Action").selectOption("archive");
  await bar.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByRole("status").filter({ hasText: "1 piece archived." })).toBeVisible({ timeout: 20_000 });
  await expect(row).toHaveCount(0);
  await page.goto(`/admin/products?q=${encodeURIComponent(name)}&status=ARCHIVED`);
  await expect(row).toContainText("Archived");
  expect(errors).toEqual([]);
});

test("every page is sent with the security headers", async ({ request }) => {
  for (const path of ["/", "/admin/sign-in"]) {
    const headers = (await request.get(path)).headers();
    expect(headers["x-frame-options"], path).toBe("DENY");
    expect(headers["content-security-policy"], path).toContain("frame-ancestors 'none'");
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    expect(headers["referrer-policy"], path).toBe("strict-origin-when-cross-origin");
    expect(headers["strict-transport-security"], path).toContain("max-age=");
    expect(headers["x-powered-by"], path).toBeUndefined();
  }
  const admin = (await request.get("/admin/sign-in")).headers();
  expect(admin["x-robots-tag"]).toBe("noindex, nofollow");
  expect(admin["cache-control"]).toContain("no-store");
});

test("deeper reports: the funnel, sources, lifetime value and cohorts, with their downloads", async ({ page }, testInfo) => {
  const errors = watchConsole(page);
  await signIn(page, testInfo.project.name);
  await page.goto("/admin/sales?period=30d");
  const tabs = page.getByRole("navigation", { name: "Reports" });
  await expect(tabs.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");

  // Funnel and marketing keeps the period chosen on the overview.
  await tabs.getByRole("link", { name: "Funnel and marketing" }).click();
  await expect(page).toHaveURL(/\/admin\/sales\/funnel\?period=30d/);
  await expect(page.getByRole("heading", { level: 2, name: "Funnel" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Marketing by source" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Line" })).toHaveCount(0); // visits have no line
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "report-funnel");
  for (const [report, header] of [
    ["funnel", "Step,Visitors,Of the step before (%)"],
    ["sources", "Source,Visitors,Orders,Conversion (%)"],
  ]) {
    const res = await page.request.get(`/admin/sales/export/${report}?period=30d`);
    expect(res.status()).toBe(200);
    expect((await res.text()).replace(/^﻿/, "")).toMatch(new RegExp(`^${header.replace(/[()]/g, "\\$&")}`));
  }

  // Customers: lifetime value and cohorts.
  await page.getByRole("navigation", { name: "Reports" }).getByRole("link", { name: "Customers" }).click();
  await expect(page).toHaveURL(/\/admin\/sales\/customers$/);
  const value = page.getByRole("list", { name: "Customer value" });
  await expect(value.getByText("Customers", { exact: true })).toBeVisible();
  await expect(value.getByText("Came back", { exact: true })).toBeVisible();
  await expect(page.getByRole("table", { name: "Cohorts by first-order month" })).toBeVisible();
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "report-customers");
  const cohortsCsv = await page.request.get("/admin/sales/export/cohorts");
  expect(cohortsCsv.status()).toBe(200);
  expect((await cohortsCsv.text()).replace(/^﻿/, "")).toMatch(/^First order month,Customers,Ordered in month 1 \(%\)/);
  expect(errors).toEqual([]);
});

test("the products list finds a piece by name as you type, and filters at once", async ({ page }, testInfo) => {
  const errors = watchConsole(page);
  await signIn(page, testInfo.project.name);
  await page.goto("/admin/products");
  const results = page.getByRole("status").filter({ hasText: /pieces?$|No pieces match/ });
  await expect(results).not.toHaveText("1 piece");
  // No Enter, no Filter button: the list follows the typing.
  await page.getByRole("searchbox", { name: "Name or SKU" }).pressSequentially("rawan cuff", { delay: 30 });
  await expect(page).toHaveURL(/[?&]q=rawan\+cuff/);
  await expect(results).toHaveText("1 piece");
  await expect(page.getByText("Rawan Cuff", { exact: true })).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Name or SKU" })).toBeFocused();
  // A list choice applies straight away, keeping the words typed.
  await page.getByLabel("Line").selectOption("FASHION");
  await expect(page).toHaveURL(/line=FASHION/);
  await expect(results).toHaveText("No pieces match.");
  await expect(page.getByRole("searchbox", { name: "Name or SKU" })).toHaveValue("rawan cuff");
  expect(errors).toEqual([]);
});

test("bulk upload: a file with problems saves nothing, then pieces and their photos arrive as drafts", async ({ page }, testInfo) => {
  const errors = watchConsole(page);
  const project = testInfo.project.name;
  await signIn(page, project);
  await page.goto("/admin/products");
  await page.getByRole("link", { name: "Import from a spreadsheet" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Import pieces" })).toBeVisible();
  await expectAccessible(page);

  // The template downloads with the columns the import reads.
  const template = await page.request.get("/admin/products/import/template");
  expect(template.status()).toBe(200);
  expect(await template.text()).toMatch(/^﻿?handle,name,line,category,/);

  const stamp = `${project}-${Date.now()}`;
  const head = "handle,name,line,category,price,stock,size";
  const csv = (...rows: string[]) => ({ name: "pieces.csv", mimeType: "text/csv", buffer: Buffer.from([head, ...rows].join("\n")) });
  const sheet = page.getByLabel("Choose the CSV file");

  // Problems are listed by row; nothing can be imported.
  await sheet.setInputFiles(csv(`bad-${stamp},E2E bad,Gold,Earrings,100,1,`, `bad2-${stamp},E2E bad 2,Fashion,Earrings,,1,`));
  const problems = page.getByRole("alert").filter({ hasText: "Nothing was saved" });
  await expect(problems).toContainText("Row 2 · line");
  await expect(problems).toContainText("Row 3 · price");
  await expect(page.getByRole("button", { name: "Import" })).toBeDisabled();

  // A good file: two pieces, the second in two sizes.
  const a = `hoop-${stamp}`;
  const nameA = `E2E ${stamp} hoops`;
  await sheet.setInputFiles(csv(`${a},${nameA},Fashion,Earrings,1850,4,`, `ring-${stamp},E2E ${stamp} ring,Fashion,Rings,1200,2,6`, `ring-${stamp},,,,1200,3,7`));
  const table = page.getByRole("table");
  await expect(table.getByRole("caption")).toHaveText("2 pieces from 3 rows, ready to add as drafts.");
  await expect(table.getByRole("row", { name: new RegExp(nameA) })).toContainText("Rs 1,850");

  // Photos, matched by name; one that matches nothing is named.
  const jpeg = await sharp({ create: { width: 1300, height: 1300, channels: 3, background: { r: 214, g: 200, b: 178 } } }).jpeg().toBuffer();
  await page.getByLabel("Choose photos").setInputFiles([
    { name: `${a}.jpg`, mimeType: "image/jpeg", buffer: jpeg },
    { name: `${a}-2-worn.jpg`, mimeType: "image/jpeg", buffer: jpeg },
    { name: "mystery.jpg", mimeType: "image/jpeg", buffer: jpeg },
  ]);
  await expect(page.getByText("3 photos chosen: 2 matched to 1 piece.")).toBeVisible();
  await expect(page.getByText(/Not matched to any piece.*mystery\.jpg/)).toBeVisible();
  await expect(table.getByRole("row", { name: new RegExp(nameA) }).getByRole("cell").nth(4)).toHaveText("2");
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "bulk-import-check");

  await page.getByRole("button", { name: "Import 2 pieces as drafts" }).click();
  await expect(page.getByRole("heading", { name: "2 pieces added as drafts" })).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText("Photos: 2 of 2 uploaded.")).toBeVisible({ timeout: 30_000 });
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "bulk-import-done");

  // The piece is a draft with both photos, the worn shot second.
  await page.getByRole("link", { name: `Open ${nameA}` }).click();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(nameA);
  await expect(page.getByRole("main").getByText("draft", { exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Photo 1 (shown in listings): describe it" })).toHaveValue(nameA);
  await expect(page.getByRole("textbox", { name: "Photo 2: describe it" })).toHaveValue(`${nameA}, worn`);
  expect(errors).toEqual([]);
});
