import { afterEach, describe, expect, it, vi } from "vitest";
import { shopContact, whatsappLink } from "./contact";

afterEach(() => vi.unstubAllEnvs());

describe("shopContact", () => {
  it("is empty until the details are set", () => {
    vi.stubEnv("CONTACT_WHATSAPP", "");
    vi.stubEnv("CONTACT_EMAIL", "");
    expect(shopContact()).toEqual({ whatsapp: null, email: null });
  });
  it("reads a Pakistani mobile and an email", () => {
    vi.stubEnv("CONTACT_WHATSAPP", "0300 1234567");
    vi.stubEnv("CONTACT_EMAIL", "hello@zivan.pk");
    const c = shopContact();
    expect(c.whatsapp?.e164).toBe("+923001234567");
    expect(c.email).toBe("hello@zivan.pk");
  });
  it("ignores malformed values", () => {
    vi.stubEnv("CONTACT_WHATSAPP", "call us");
    vi.stubEnv("CONTACT_EMAIL", "<script>@x");
    expect(shopContact()).toEqual({ whatsapp: null, email: null });
  });
});

describe("whatsappLink", () => {
  it("builds an encoded wa.me link", () => {
    expect(whatsappLink("+923001234567", "Hi & hello")).toBe("https://wa.me/923001234567?text=Hi+%26+hello");
    expect(whatsappLink("+923001234567")).toBe("https://wa.me/923001234567");
  });
});
