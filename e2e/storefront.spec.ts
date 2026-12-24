import { expect, test } from "@playwright/test";
import { activate, attachScreenshot, demoPieceNames, expectAccessible, isMobile, pickSize, watchConsole } from "./helpers";

test.describe("Home", () => {
  test("renders, is accessible and logs no errors", async ({ page }, testInfo) => {
    const errors = watchConsole(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Made to be worn");
    await expectAccessible(page);
    await attachScreenshot(page, testInfo, "home");
    expect(errors).toEqual([]);
  });

  test("newsletter sign-up never puts the email in the URL", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Email address").fill("test@example.com");
    await page.getByRole("button", { name: "Subscribe" }).click();
    // The page has other status lines too (the wishlist announcer), so find this one by its words.
    await expect(page.getByRole("status").filter({ hasText: "Thank you" })).toBeVisible();
    expect(page.url()).not.toContain("example.com");
  });

  test("mobile menu moves focus in and returns it on Escape", async ({ page }, testInfo) => {
    test.skip(!isMobile(testInfo), "The drawer is the phone navigation");
    await page.goto("/");
    const open = page.getByRole("button", { name: "Open menu" });
    await open.click();
    const drawer = page.getByRole("dialog", { name: "Menu" });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole("button", { name: "Close menu" })).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    // The last item: the shopping assistant (on in the tests), after Track your order.
    await expect(drawer.getByRole("button", { name: "Ask ZIVAN" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Menu" })).toBeHidden();
    await expect(open).toBeFocused();
  });

  test("desktop mega-menu opens on focus", async ({ page }, testInfo) => {
    test.skip(isMobile(testInfo), "The mega-menu is desktop navigation");
    await page.goto("/");
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Silver" }).focus();
    await expect(page.getByRole("link", { name: "Everyday Silver" })).toBeVisible();
  });
});

test.describe("Listing", () => {
  test("line page is accessible and lists the line's products", async ({ page }, testInfo) => {
    const errors = watchConsole(page);
    await page.goto("/silver");
    await expect(page.getByRole("heading", { level: 1, name: "Silver Jewelry" })).toBeVisible();
    await expect.poll(async () => (await demoPieceNames(page)).length).toBe(8);
    // Product photos fill their 4:5 frame (regression: the placeholder once collapsed to its drawing's height).
    const photo = page.getByRole("img", { name: "Halo Band Ring, product photo" });
    const [frame, image] = await Promise.all([photo.locator("..").boundingBox(), photo.boundingBox()]);
    expect(Math.round(image!.height)).toBe(Math.round(frame!.height));
    expect(frame!.height / frame!.width).toBeCloseTo(1.25, 1);
    await expectAccessible(page);
    await attachScreenshot(page, testInfo, "listing");
    expect(errors).toEqual([]);
  });

  test("price and stock filters narrow the list", async ({ page }, testInfo) => {
    await page.goto("/silver");
    if (isMobile(testInfo)) {
      await page.getByRole("button", { name: /Filter and sort/ }).click();
      const sheet = page.getByRole("dialog", { name: "Filter and sort" });
      await sheet.getByLabel("Under Rs 5,000").check();
      await sheet.getByLabel("In stock only").check();
      await sheet.getByRole("button", { name: "Show 1 piece" }).click();
    } else {
      const sidebar = page.getByRole("complementary", { name: "Filters" });
      await sidebar.getByLabel("Under Rs 5,000").check();
      await sidebar.getByLabel("In stock only").check();
    }
    await expect(page.getByText("1 piece", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { level: 3 })).toHaveText(["Halo Band Ring"]);
  });

  test("material and category filters combine, live in the address and survive Back", async ({ page }, testInfo) => {
    await page.goto("/fashion?metal=brass&category=earrings");
    await expect(page.getByText("2 pieces", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { level: 3 })).toHaveText(["Zara Hoops", "Mira Pearl Drops"]);
    const chips = page.getByRole("list", { name: "Filters on" });
    await expect(chips.getByRole("button")).toHaveCount(2);
    await expectAccessible(page);
    await attachScreenshot(page, testInfo, "listing-filtered");

    // Open a piece and come back: the same filters and pieces.
    await page.getByRole("heading", { level: 3, name: "Zara Hoops" }).click();
    await expect(page).toHaveURL(/\/fashion\/earrings\/zara-hoops$/);
    await page.goBack();
    await expect(page.getByText("2 pieces", { exact: true })).toBeVisible();
    const back = new URL(page.url());
    expect([back.pathname, back.searchParams.get("metal"), back.searchParams.get("category")]).toEqual(["/fashion", "brass", "earrings"]);

    // Each chip removes one filter; Clear all removes the rest.
    await chips.getByRole("button", { name: /Earrings/ }).click();
    await expect(page).toHaveURL(/\/fashion\?metal=brass$/);
    await page.getByRole("button", { name: "Clear all" }).click();
    await expect(page).toHaveURL(/\/fashion$/);
    await expect.poll(async () => (await demoPieceNames(page)).length).toBe(8);

    // Values the listing does not have are ignored, not trusted.
    await page.goto("/fashion?metal=%3Cscript%3E&size=99");
    await expect.poll(async () => (await demoPieceNames(page)).length).toBe(8);
    await expect(page.getByRole("list", { name: "Filters on" })).toHaveCount(0);
  });

  test("on a phone, plating and nickel-free apply from the sheet", async ({ page }, testInfo) => {
    test.skip(!isMobile(testInfo), "The sheet is the phone's filter panel");
    await page.goto("/fashion");
    await page.getByRole("button", { name: /Filter and sort/ }).click();
    const sheet = page.getByRole("dialog", { name: "Filter and sort" });
    await sheet.getByLabel(/^18k gold/).check();
    await sheet.getByLabel("Nickel-free only").check();
    await sheet.getByRole("button", { name: "Show 1 piece" }).click();
    await expect(page.getByRole("button", { name: "Filter and sort (2)" })).toBeVisible();
    await expect(page).toHaveURL(/\/fashion\?plating=18k-gold&nickel=1$/);
    await expect(page.getByRole("heading", { level: 3 })).toHaveText(["Zara Hoops"]);
  });

  test("sorting by price puts the cheapest first", async ({ page }, testInfo) => {
    test.skip(isMobile(testInfo), "Covered by the sheet on phones; the select is desktop only");
    await page.goto("/fashion");
    await page.getByLabel("Sort by").selectOption("price-asc");
    await expect(page.getByRole("heading", { level: 3 }).first()).toHaveText("Ghungroo Anklet");
  });

  test("category chips lead to category pages", async ({ page }) => {
    await page.goto("/silver");
    await page.getByRole("navigation", { name: "Silver Jewelry categories" }).getByRole("link", { name: "Rings", exact: true }).click();
    await expect(page).toHaveURL("/silver/rings");
    await expect(page.getByRole("heading", { level: 1, name: "Silver Rings" })).toBeVisible();
  });
});

test.describe("Product", () => {
  test("is accessible and has structured data", async ({ page }, testInfo) => {
    const errors = watchConsole(page);
    await page.goto("/silver/rings/halo-band-ring");
    await expect(page.getByRole("heading", { level: 1, name: "Halo Band Ring" })).toBeVisible();
    const blocks = (await page.locator('script[type="application/ld+json"]').allTextContents()).map((t) => JSON.parse(t));
    const jsonLd = blocks.find((b) => b["@type"] === "Product");
    expect(jsonLd.offers).toMatchObject({ priceCurrency: "PKR", price: "4950" });
    expect(jsonLd.url).toMatch(/^https?:\/\/[^/]+\/silver\/rings\/halo-band-ring$/);
    // Breadcrumbs for search results: Home > Silver Jewelry > Rings > the piece.
    const crumbs = blocks.find((b) => b["@type"] === "BreadcrumbList");
    expect(crumbs.itemListElement.map((i: { name: string }) => i.name)).toEqual(["Home", "Silver Jewelry", "Rings", "Halo Band Ring"]);
    // Rating and reviews are read from the seeded database, not hard-coded.
    expect(jsonLd.aggregateRating).toMatchObject({ ratingValue: 4.8, reviewCount: 23 });
    await expect(page.getByRole("heading", { name: "4.8 out of 5" })).toBeVisible();
    // The 6 newest in full; the next 14 open with "More reviews", which needs no script. All 23 count
    // towards the rating; the page lists the 20 newest, so phones are not slowed by long review lists.
    await expect(page.getByRole("list", { name: "Latest reviews" }).getByRole("listitem")).toHaveCount(6);
    await page.getByText("More reviews (14)").click();
    await expect(page.getByRole("list", { name: "More reviews" }).getByRole("listitem")).toHaveCount(14);
    await expect(page.getByText("Showing the 20 newest of 23 reviews.", { exact: false })).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/silver\/rings\/halo-band-ring$/);
    await expectAccessible(page);
    await attachScreenshot(page, testInfo, "product");
    expect(errors).toEqual([]);
  });

  test("says only what is saved for the piece", async ({ page }, testInfo) => {
    // Marked nickel-free, with its own dimensions and care notes.
    await page.goto("/fashion/earrings/zara-hoops");
    await expect(page.getByText("Nickel-free", { exact: true })).toBeVisible();
    await page.getByText("Details and materials").click();
    await expect(page.getByText("Hoop 30 mm across")).toBeVisible();
    await expect(page.getByText("ZIVAN box and pouch")).toBeVisible();
    await page.locator("summary").filter({ hasText: /^Care/ }).click();
    await expect(page.getByText("Take off before you sleep.")).toBeVisible();
    await page.getByText("Delivery and exchanges").click();
    await expect(page.getByText(/^Delivered in .* working days across Pakistan.*Exchange unworn pieces within 7 days/)).toBeVisible();
    await expectAccessible(page);
    await attachScreenshot(page, testInfo, "product-facts");

    // Not marked nickel-free: no such claim. Silver says 925 because its saved purity does.
    await page.goto("/fashion/bracelets/sana-cuff");
    await expect(page.getByRole("heading", { level: 1, name: "Sana Cuff" })).toBeVisible();
    await expect(page.getByText("Nickel-free", { exact: true })).toHaveCount(0);
    await page.goto("/silver/rings/halo-band-ring");
    await expect(page.getByText("92.5% pure silver")).toBeVisible();
  });

  test("opens a photo full screen, zooms in, moves between photos and gives focus back", async ({ page, browserName }, testInfo) => {
    const errors = watchConsole(page);
    await page.goto("/silver/rings/halo-band-ring");
    const first = page.getByRole("button", { name: /^Zoom in: .*photo 1 of 4$/ });
    await activate(first, browserName);
    const zoom = page.getByRole("dialog");
    await expect(zoom).toHaveAccessibleName("Halo Band Ring, photo 1 of 4");
    await expect(zoom.getByText("Photo 1 of 4")).toBeVisible();
    await expectAccessible(page);
    await attachScreenshot(page, testInfo, "product-zoom");

    await zoom.getByRole("button", { name: "Next photo" }).click();
    await expect(zoom.getByText("Photo 2 of 4")).toBeVisible();
    await expect(zoom).toHaveAccessibleName("Halo Band Ring, photo 2 of 4");
    await page.keyboard.press("ArrowRight");
    await expect(zoom.getByText("Photo 3 of 4")).toBeVisible();
    await zoom.getByRole("button", { name: "Previous photo" }).click();
    await zoom.getByRole("button", { name: "Previous photo" }).click();
    await zoom.getByRole("button", { name: "Previous photo" }).click();
    await expect(zoom.getByText("Photo 4 of 4")).toBeVisible(); // wraps round

    // Zoomed in, the photo doubles and scrolls to pan; the arrow keys no longer change photo.
    const toggle = zoom.getByRole("button", { name: "Zoom in" }).first();
    await toggle.click();
    await expect(zoom.getByRole("button", { name: "Zoom out" }).first()).toHaveAttribute("aria-pressed", "true");
    const pan = zoom.getByRole("region", { name: /Zoomed photo/ });
    expect(await pan.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await page.keyboard.press("ArrowRight");
    await expect(zoom.getByText("Photo 4 of 4")).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(first).toBeFocused();
    expect(errors).toEqual([]);
  });

  test("shows the delivery fee and arrival days for a city, and remembers the city", async ({ page }) => {
    const errors = watchConsole(page);
    await page.goto("/fashion/earrings/zara-hoops");
    const box = page.getByLabel("Deliver to");
    const estimate = page.locator(`#${await box.getAttribute("aria-describedby")}`);
    await expect(estimate).toContainText("Enter your city");
    await box.fill("lahore");
    // Rs 1,850 is under the free-delivery size; the date range is two to five working days from today.
    await expect(estimate).toContainText(/Rs 250 delivery to Lahore\. Usually arrives \w{3} \d{1,2} \w{3} – \w{3} \d{1,2} \w{3}/);
    await expectAccessible(page);

    // A piece over the free-delivery size, the city kept from the last page.
    await page.goto("/silver/earrings/noor-drop-earrings");
    await expect(page.getByLabel("Deliver to")).toHaveValue("Lahore");
    await expect(page.locator(`#${await page.getByLabel("Deliver to").getAttribute("aria-describedby")}`)).toContainText("Free delivery to Lahore");
    expect(errors).toEqual([]);
  });

  test("a piece without reviews of its own shows the shop's rating, never as its own", async ({ page }, testInfo) => {
    const errors = watchConsole(page);
    await page.goto("/fashion/bracelets/sana-cuff");
    await expect(page.getByRole("heading", { level: 1, name: "Sana Cuff" })).toBeVisible();
    await expect(page.getByText(/^from [\d,]+ reviews across ZIVAN$/)).toBeVisible();
    await expect(page.getByText("Not enough reviews of this piece yet.")).toBeVisible();
    // Structured data carries only the piece's own rating, so here there is none.
    const blocks = (await page.locator('script[type="application/ld+json"]').allTextContents()).map((t) => JSON.parse(t));
    const product = blocks.find((b) => b["@type"] === "Product");
    expect(product).toBeDefined();
    expect(product.aggregateRating).toBeUndefined();
    await expectAccessible(page);
    await attachScreenshot(page, testInfo, "product-store-rating");

    // A piece with its own stars shows those instead.
    await page.goto("/silver/rings/halo-band-ring");
    await expect(page.getByText(/reviews across ZIVAN/)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("asks for a ring size before adding to the bag", async ({ page }) => {
    await page.goto("/silver/rings/halo-band-ring");
    const add = page.getByRole("button", { name: "Add to bag" }).first();
    await add.click();
    await expect(page.getByText("Choose a ring size to continue.")).toBeVisible();
    const sizes = page.getByRole("group", { name: /Ring size/ });
    await expect(sizes.getByRole("radio", { name: "10, sold out" })).toBeDisabled();
    await pickSize(sizes, "8");
    await expect(sizes).toHaveAccessibleName("Ring size: 8");
    await add.click();
    await expect(page.getByRole("status").filter({ hasText: "added" })).toContainText("Halo Band Ring, size 8, added to your bag.");
    await expect(page.getByRole("link", { name: "Bag, 1 item" })).toBeVisible();
  });

  test("Complete the look suggests other categories of the line, never repeated below", async ({ page }, testInfo) => {
    await page.goto("/fashion/earrings/zara-hoops");
    const look = page.locator("section", { has: page.getByRole("heading", { level: 2, name: "Wear it with" }) });
    await expect(look.getByText("Complete the look")).toBeVisible();
    const hrefs = async (section: typeof look) =>
      [...new Set(await section.locator("a[href]").evaluateAll((as) => as.map((a) => a.getAttribute("href")!)))].filter((h) => /^\/(silver|fashion)\/[^/]+\/[^/]+$/.test(h));
    const lookPieces = await hrefs(look);
    expect(lookPieces.length).toBeGreaterThanOrEqual(2);
    const categories = lookPieces.map((h) => h.split("/")[2]);
    expect(lookPieces.every((h) => h.startsWith("/fashion/"))).toBe(true);
    expect(categories).not.toContain("earrings");
    expect(new Set(categories).size).toBe(categories.length); // one per category

    const more = page.locator("section", { has: page.getByRole("heading", { level: 2, name: "More to discover" }) });
    const morePieces = await hrefs(more);
    expect(morePieces.filter((h) => lookPieces.includes(h))).toEqual([]);
    await look.scrollIntoViewIfNeeded();
    await expectAccessible(page);
    await attachScreenshot(page, testInfo, "product-complete-the-look");
  });

  test("sold-out pieces cannot be added", async ({ page }) => {
    await page.goto("/silver/anklets/mahi-anklet");
    await expect(page.getByRole("button", { name: "Sold out" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Buy now" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /^Tell me when it is back/ })).toBeVisible();
  });

  test("Buy now asks for a size, then goes straight to checkout with the piece, once", async ({ page }, testInfo) => {
    const errors = watchConsole(page);
    // Each project buys its own size: checkout holds stock, and each size has only 3 in the demo catalog.
    const size = ["6", "7", "8", "9"][["mobile", "desktop", "mobile-safari", "desktop-safari"].indexOf(testInfo.project.name)] ?? "6";
    await page.goto("/silver/rings/halo-band-ring");
    const buy = page.getByRole("button", { name: "Buy now" });
    await buy.click();
    await expect(page.getByText("Choose a ring size to continue.")).toBeVisible();
    await expect(page).toHaveURL(/\/halo-band-ring$/);
    await expectAccessible(page);
    await attachScreenshot(page, testInfo, "product-buy-now");

    await pickSize(page.getByRole("group", { name: /Ring size/ }), size);
    await buy.click();
    await expect(page).toHaveURL(/\/checkout$/);
    await expect(page.getByRole("dialog", { name: /^Your bag/ })).toBeHidden(); // no slide-out bag on the way
    const summary = page.getByRole("complementary", { name: "Order summary" });
    await expect(summary.getByText("Halo Band Ring")).toBeVisible();
    await expect(page.getByRole("link", { name: "Bag, 1 item" })).toBeVisible();

    // Back and Buy now again: the piece is already in the bag, so it is not added twice.
    await page.goBack();
    await pickSize(page.getByRole("group", { name: /Ring size/ }), size);
    await buy.click();
    await expect(page).toHaveURL(/\/checkout$/);
    await expect(page.getByRole("link", { name: "Bag, 1 item" })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("unknown products show the branded 404 page, kept out of search results", async ({ page }) => {
    await page.goto("/silver/rings/not-a-real-piece");
    await expect(page.getByRole("heading", { name: "This piece has moved on" })).toBeVisible();
    // Inside the shop's own header and footer: one logo, not a second header of its own.
    await expect(page.getByRole("link", { name: "ZIVAN home" })).toHaveCount(1);
    await expect(page.getByRole("contentinfo")).toBeVisible();
    // The page streams, so its status is 200 (a new piece must render without a rebuild, so unknown
    // addresses cannot be refused up front). Next.js marks it noindex instead: no soft 404 in results.
    await expect(page.locator('meta[name="robots"][content="noindex"]').first()).toBeAttached();
  });
});

test.describe("Search engines", () => {
  test("the sitemap lists live pieces at clean addresses, and a non-production copy keeps crawlers out", async ({ request }) => {
    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.ok()).toBe(true);
    expect(sitemap.headers()["content-type"]).toContain("xml");
    const urls = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
    expect(urls).toEqual(expect.arrayContaining(["/", "/silver", "/silver/rings", "/silver/rings/halo-band-ring", "/fashion/earrings/zara-hoops", "/gifts/eid", "/size-guide"]));
    expect(urls.filter((u) => /^\/(admin|api|checkout|account|bag|order|preview|search|track|wishlist)(\/|$)/.test(u))).toEqual([]);
    // Collections with a page of their own elsewhere (New in, gift edits) redirect, so they are not listed.
    expect(urls).not.toContain("/collections/new-in");
    expect(urls).not.toContain("/collections/eid");
    expect(new Set(urls).size).toBe(urls.length);

    // The tests run a non-production build: every crawler is kept out (production rules are unit-tested).
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toMatch(/Disallow: \/\s*$/m);
    expect(robots).not.toContain("Allow: /");
  });

  test("pages have one address whatever is appended, and a share image", async ({ page, request }) => {
    await page.goto("/fashion?metal=brass&utm_source=instagram");
    expect(new URL((await page.locator('link[rel="canonical"]').getAttribute("href"))!).pathname).toBe("/fashion");
    await page.goto("/?utm_source=whatsapp");
    expect(new URL((await page.locator('link[rel="canonical"]').getAttribute("href"))!).pathname).toBe("/");
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toBeAttached();

    const image = await page.locator('meta[property="og:image"]').getAttribute("content");
    const response = await request.get(new URL(image!).pathname + new URL(image!).search);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toBe("image/png");
  });
});

test("a piece's old address, after it moved to another line or category, leads to where it is now", async ({ page }) => {
  // Halo Band Ring is a Silver ring: an address with another line or category is an old link.
  for (const address of ["/fashion/rings/halo-band-ring", "/silver/earrings/halo-band-ring"]) {
    await page.goto(address);
    await expect(page).toHaveURL(/\/silver\/rings\/halo-band-ring$/);
  }
  await expect(page.getByRole("heading", { level: 1, name: "Halo Band Ring" })).toBeVisible();
});

test.describe("Content security policy", () => {
  test("blocks injected handlers and other sites' scripts, while the shop's own scripts run", async ({ page }) => {
    const response = await page.goto("/");
    const policy = response!.headers()["content-security-policy"];
    expect(policy).toContain("script-src-attr 'none'");
    expect(policy).toContain("frame-ancestors 'none'");

    const outcome = await page.evaluate(async () => {
      const blocked: string[] = [];
      document.addEventListener("securitypolicyviolation", (e) => blocked.push(e.effectiveDirective));
      const box = document.createElement("div");
      box.innerHTML = `<img src="data:," onerror="window.__injected = true">`;
      document.body.append(box);
      const script = document.createElement("script");
      script.src = "https://evil.example/x.js";
      document.body.append(script);
      await new Promise((done) => setTimeout(done, 1000));
      return { blocked, injected: "__injected" in window };
    });
    expect(outcome.injected).toBe(false);
    expect(outcome.blocked).toContain("script-src-attr");
    expect(outcome.blocked).toContain("script-src-elem");
  });
});
