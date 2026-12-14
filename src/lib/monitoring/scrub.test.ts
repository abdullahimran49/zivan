import { describe, expect, it } from "vitest";
import { scrubEvent, scrubText, scrubUrl } from "./scrub";

describe("scrubText", () => {
  it("masks Pakistani mobile numbers however they are written", () => {
    for (const n of ["03001234567", "0300 1234567", "0300-1234567", "+92 300 1234567", "923001234567", "+92-300-1234567"]) {
      expect(scrubText(`call ${n} now`)).toBe("call [phone] now");
    }
  });

  it("masks email addresses and long numbers", () => {
    expect(scrubText("no account for hina.k+shop@example.com.pk")).toBe("no account for [email]");
    expect(scrubText("card 4111111111111111")).toBe("card [number]");
  });

  it("keeps order numbers, prices and ids that are not personal", () => {
    expect(scrubText("Order ZV-10234 failed: Rs 2,100 (variant cmx1abc)")).toBe("Order ZV-10234 failed: Rs 2,100 (variant cmx1abc)");
  });

  it("removes the token from private order links", () => {
    expect(scrubText("GET /order/abc123.sig456/exchange")).toBe("GET /order/[token]/exchange");
    expect(scrubText("fetch failed: /account/verify?token=abc&next=/")).toBe("fetch failed: /account/verify?token=[hidden]&next=/");
  });
});

describe("scrubUrl", () => {
  it("drops the query string", () => {
    expect(scrubUrl("https://zivan.pk/account/verify?token=secret&utm_source=x")).toBe("https://zivan.pk/account/verify");
    expect(scrubUrl("https://zivan.pk/search?q=0300 1234567")).toBe("https://zivan.pk/search");
  });
});

describe("scrubEvent", () => {
  it("removes user, cookies, headers and bodies, and scrubs every string", () => {
    const event = {
      message: "Could not reach 0300 1234567",
      user: { email: "a@b.pk", ip_address: "1.2.3.4" },
      transaction: "/order/tok.sig",
      request: { url: "https://zivan.pk/order/tok.sig?placed=1", cookies: { zv: "x" }, headers: { cookie: "x", authorization: "Bearer y" }, data: { phone: "03001234567" } },
      exception: { values: [{ type: "Error", value: "duplicate key a@b.pk" }] },
      breadcrumbs: [{ category: "navigation", data: { from: "/checkout?code=X", to: "/order/tok.sig" } }],
      extra: { nested: { deeper: ["+92 300 1234567"] } },
      tags: { digest: "2689772343" },
    };
    const out = scrubEvent(event);
    expect(out).not.toHaveProperty("user");
    expect(out.request).toEqual({ url: "https://zivan.pk/order/[token]" });
    expect(out.message).toBe("Could not reach [phone]");
    expect(out.transaction).toBe("/order/[token]");
    expect(out.exception.values[0].value).toBe("duplicate key [email]");
    expect(out.breadcrumbs[0].data).toEqual({ from: "/checkout", to: "/order/[token]" });
    expect(out.extra.nested.deeper[0]).toBe("[phone]");
    expect(out.tags.digest).toBe("2689772343");
    // The original is left alone.
    expect(event.user.email).toBe("a@b.pk");
  });
});
