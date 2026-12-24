import { describe, expect, it } from "vitest";
import { cleanPath, deviceOf, isBot, isVisitorId, newVisitorId, optedOut, parseClientEvent, sourceOf } from "./events";

const chrome = "Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const desktop = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

describe("visit log rules", () => {
  it("makes random visitor ids in the format it accepts", () => {
    const a = newVisitorId();
    expect(isVisitorId(a)).toBe(true);
    expect(newVisitorId()).not.toBe(a);
    for (const bad of [undefined, "", "short", "x".repeat(23), "a/b+c=d".padEnd(22, "a"), "<script>alert(1)</script>"]) expect(isVisitorId(bad)).toBe(false);
  });

  it("keeps only the path of shop pages", () => {
    expect(cleanPath("/silver/rings/ayla?phone=03001234567#top")).toBe("/silver/rings/ayla");
    expect(cleanPath("/order/abc.def")).toBe("/order"); // the address is a private key: never stored
    expect(cleanPath("/preview/home")).toBeNull();
    for (const bad of ["silver", "//evil.example/x", "/admin", "/admin/orders", "/api/events", "/_next/static/x", "/media/a.webp", "/a b", "/ü", `/${"x".repeat(201)}`, 42, null]) {
      expect(cleanPath(bad), String(bad)).toBeNull();
    }
    expect(cleanPath("/administrator-tips")).toBe("/administrator-tips");
  });

  it("accepts the four browser events and nothing else", () => {
    expect(parseClientEvent({ type: "page_view", path: "/" })).toEqual({ type: "page_view", path: "/", productId: null, entry: false, referrer: null, utmSource: null });
    // Only the first page of a visit says where it came from.
    expect(parseClientEvent({ type: "page_view", path: "/", entry: true, utmSource: "ig" })).toMatchObject({ entry: true, utmSource: "ig" });
    expect(parseClientEvent({ type: "page_view", path: "/", referrer: "https://google.com/", utmSource: "ig" })).toMatchObject({ entry: false, referrer: null, utmSource: null });
    expect(parseClientEvent({ type: "product_view", path: "/p", productId: "x", entry: true })).toMatchObject({ entry: false });
    expect(parseClientEvent({ type: "product_view", path: "/p", productId: "cm1abc" })).toMatchObject({ productId: "cm1abc" });
    expect(parseClientEvent({ type: "add_to_cart", path: "/p", productId: "cm1abc" })).not.toBeNull();
    expect(parseClientEvent({ type: "checkout_started", path: "/checkout", productId: "cm1abc" })).toBeNull(); // product not expected
    expect(parseClientEvent({ type: "product_view", path: "/p" })).toBeNull(); // product required
    expect(parseClientEvent({ type: "order_placed", path: "/" })).toBeNull(); // server only
    expect(parseClientEvent({ type: "__proto__", path: "/" })).toBeNull();
    expect(parseClientEvent({ type: "product_view", path: "/p", productId: "'; DROP TABLE \"Event\"; --" })).toBeNull();
    expect(parseClientEvent([{ type: "page_view", path: "/" }])).toBeNull();
    expect(parseClientEvent(null)).toBeNull();
    expect(parseClientEvent({ type: "page_view", path: "/", entry: true, referrer: "x".repeat(501) })).toMatchObject({ referrer: null });
  });

  it("names where a visit came from without storing other sites' addresses", () => {
    const site = "zivan.pk";
    expect(sourceOf("ig", null, site)).toBe("instagram");
    expect(sourceOf("Instagram_story", null, site)).toBe("instagram");
    expect(sourceOf("newsletter-dec", null, site)).toBe("other");
    expect(sourceOf(null, null, site)).toBe("direct");
    expect(sourceOf(null, "https://l.instagram.com/?u=https%3A%2F%2Fzivan.pk", site)).toBe("instagram");
    expect(sourceOf(null, "https://www.google.com.pk/", site)).toBe("google");
    expect(sourceOf(null, "https://m.facebook.com/", site)).toBe("facebook");
    expect(sourceOf(null, "https://zivan.pk/silver", site)).toBeNull(); // moving around the shop
    expect(sourceOf(null, "https://notgoogle.com.evil.example/", site)).toBe("other");
    expect(sourceOf(null, "https://www.google.evil.example/", site)).toBe("other");
    expect(sourceOf(null, "https://www.google.co.uk/", site)).toBe("google");
    expect(sourceOf(null, "https://www.google.pk/", site)).toBe("google");
    expect(sourceOf(null, "not a url", site)).toBe("other");
  });

  it("tells phones from computers and skips bots and link previews", () => {
    expect(deviceOf(chrome)).toBe("mobile");
    expect(deviceOf(desktop)).toBe("desktop");
    expect(isBot(chrome)).toBe(false);
    expect(isBot("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Instagram 300.0")).toBe(false);
    for (const bot of ["", "Googlebot/2.1", "WhatsApp/2.23.20.0 A", "facebookexternalhit/1.1", "Mozilla/5.0 HeadlessChrome/120", "curl/8.4.0", "python-requests/2.31"]) {
      expect(isBot(bot), bot).toBe(true);
    }
  });

  it("honours Global Privacy Control and Do Not Track", () => {
    expect(optedOut(new Headers({ "sec-gpc": "1" }))).toBe(true);
    expect(optedOut(new Headers({ dnt: "1" }))).toBe(true);
    expect(optedOut(new Headers({ dnt: "0" }))).toBe(false);
    expect(optedOut(new Headers())).toBe(false);
  });
});
