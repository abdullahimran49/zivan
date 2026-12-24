import { expect, test } from "@playwright/test";
import { expectAccessible, isMobile, watchConsole } from "./helpers";

/** The WhatsApp button on every shop page. The test server's shop number is made up (playwright.config.ts). */
test("the WhatsApp button opens a chat with the shop about the page, clear of the other buttons, and stays off checkout", async ({ page, request }, testInfo) => {
  const errors = watchConsole(page);
  const button = page.getByRole("link", { name: "Chat with us on WhatsApp (opens WhatsApp)" });
  const message = async () => {
    const href = new URL((await button.getAttribute("href"))!);
    expect(href.origin + href.pathname).toBe("https://wa.me/923000000000");
    return href.searchParams.get("text");
  };
  const shot = async (name: string) => testInfo.attach(`${name}-${testInfo.project.name}`, { body: await page.screenshot({ animations: "disabled" }), contentType: "image/png" });

  // Never in the server's HTML: moving on before it hydrated would keep the last page's message (chat-dock.tsx).
  expect(await (await request.get("/")).text()).not.toContain('aria-label="Chat with us on WhatsApp');

  await page.goto("/");
  await expect(button).toBeVisible();
  await expect(button).toHaveAttribute("target", "_blank");
  await expect(button).toHaveAttribute("rel", "noopener noreferrer");
  expect(await message()).toBe("Hello ZIVAN, I have a question.");
  await shot("whatsapp-button-home");

  // On a piece: its address is typed in, and the button sits above the sticky bar and the assistant.
  await page.goto("/fashion/earrings/zara-hoops");
  await expect(button).toBeVisible();
  expect(await message()).toMatch(/^Hello ZIVAN, I have a question about this piece: https?:\/\/\S+\/fashion\/earrings\/zara-hoops$/);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2));
  const box = (await button.boundingBox())!;
  const ask = (await page.getByRole("button", { name: "Ask ZIVAN, the shopping assistant" }).boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(ask.y);
  if (isMobile(testInfo)) {
    // The sticky bar slides in once the main button has scrolled away: wait for it to settle, then compare.
    const sticky = page.locator("div.fixed.inset-x-0.bottom-0").filter({ has: page.getByRole("button", { name: "Add to bag" }) });
    await expect.poll(async () => Math.round((await sticky.boundingBox())!.y + (await sticky.boundingBox())!.height)).toBeLessThanOrEqual(page.viewportSize()!.height);
    expect(ask.y + ask.height).toBeLessThanOrEqual((await sticky.boundingBox())!.y);
  }
  await expectAccessible(page);
  await shot("whatsapp-button-product");

  // The slide-out bag covers the button: a tap where it was lands on the bag, never on WhatsApp.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole("button", { name: "Add to bag" }).first().click();
  const bag = page.getByRole("dialog", { name: /bag/i });
  await expect(bag).toBeVisible();
  const onTop = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest("dialog, a")?.tagName, [box.x + box.width / 2, box.y + box.height / 2]);
  expect(onTop).toBe("DIALOG");
  await shot("whatsapp-button-bag-open");
  await page.keyboard.press("Escape");
  await expect(bag).toBeHidden();

  // Moving to another page changes the message without a reload.
  await page.goto("/contact");
  await page.getByRole("main").getByRole("link", { name: "Finding your size" }).click();
  await expect(page).toHaveURL(/\/size-guide$/);
  await expect.poll(message).toBe("Hello ZIVAN, please help me find my size.");

  await page.goto("/checkout");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(button).toHaveCount(0);
  expect(errors).toEqual([]);
});
