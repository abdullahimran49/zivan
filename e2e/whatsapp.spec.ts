import { expect, test, type Page } from "@playwright/test";
import { E2E_WHATSAPP_VERIFY_TOKEN } from "./whatsapp-keys";
import { attachScreenshot, expectAccessible, watchConsole } from "./helpers";
import { latestWhatsApp, postWebhook, tap } from "./whatsapp";

/** A fresh mobile number for one order: "0300 1234567" as typed, and its digits as WhatsApp sends them. */
function newNumber() {
  const local = `300${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;
  return { typed: `0${local}`, digits: `92${local}` };
}

/** Places a cash-on-delivery order for Zara Hoops and returns its order number as shown ("ZV-10042"). */
async function placeOrder(page: Page, typed: string) {
  await page.goto("/fashion/earrings/zara-hoops");
  await page.getByRole("button", { name: "Add to bag" }).first().click();
  await expect(page.getByRole("link", { name: "Bag, 1 item" })).toBeVisible();
  await page.goto("/checkout");
  await page.getByLabel("Full name").fill("Hina WhatsApp");
  await page.getByLabel("Mobile number").fill(typed);
  await page.getByLabel("House number and street").fill("House 9, Street 3");
  await page.getByLabel("City or town").fill("Lahore");
  await page.getByRole("button", { name: /^Place order/ }).click();
  await expect(page).toHaveURL(/\/order\//);
  const label = (await page.getByText(/^Order ZV-\d+$/).textContent())!;
  return label.replace("Order ", "");
}

test("the WhatsApp confirmation's buttons confirm one order and cancel another", async ({ page, request }, testInfo) => {
  const errors = watchConsole(page);
  const start = Date.now();

  // Placed: the confirmation goes out with the order's details, cash to collect included.
  const one = newNumber();
  const first = await placeOrder(page, one.typed);
  const sent = await latestWhatsApp(one.digits, "confirm", start);
  expect(sent.template).toBe("order_confirmation");
  expect(sent.values).toEqual(["Hina", first, "Zara Hoops", "Rs 2,100", "Lahore"]);

  // A tap from another number, or an unsigned delivery, changes nothing.
  expect((await tap(request, newNumber().digits, sent.id, "Confirm order")).status()).toBe(200);
  expect((await postWebhook(request, { messages: [] }, "wrong-secret")).status()).toBe(401);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Thank you, Hina" })).toBeVisible();

  // Confirm order: confirmed straight away. The outbox file is written a moment before the message is
  // saved as sent, and a tap on a message not yet saved is ignored; so tap again until it counts
  // (a repeated tap changes nothing).
  await expect(async () => {
    expect((await tap(request, one.digits, sent.id, "Confirm order")).status()).toBe(200);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Being prepared" })).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await expectAccessible(page);
  await attachScreenshot(page, testInfo, "order-confirmed-on-whatsapp");

  // Cancel order on a second order: cancelled, nothing owed.
  const two = newNumber();
  await placeOrder(page, two.typed);
  const second = await latestWhatsApp(two.digits, "confirm", start);
  await expect(async () => {
    expect((await tap(request, two.digits, second.id, "Cancel order")).status()).toBe(200);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "This order is closed" })).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  expect(errors).toEqual([]);
});

test("the webhook answers Meta's subscription check only with the right token", async ({ request }) => {
  const check = (token: string) => request.get(`/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(token)}&hub.challenge=8215`);
  const ok = await check(E2E_WHATSAPP_VERIFY_TOKEN);
  expect(ok.status()).toBe(200);
  expect(await ok.text()).toBe("8215");
  expect((await check("not-the-token")).status()).toBe(403);
});
