import { describe, expect, it } from "vitest";
import { contactFrom, whatsappLink } from "./contact";
import { defaultShop, parseShop } from "./store-settings";

describe("contactFrom", () => {
  it("is empty until the details are set", () => {
    expect(contactFrom(defaultShop)).toEqual({ whatsapp: null, email: null, instagram: null, hours: null });
  });
  it("shows the saved number the way shoppers write it, and links Instagram", () => {
    const c = contactFrom({ ...defaultShop, whatsapp: "+923001234567", email: "hello@zivan.pk", instagram: "zivan.pk" });
    expect(c.whatsapp).toEqual({ e164: "+923001234567", display: "0300 1234567" });
    expect(c.email).toBe("hello@zivan.pk");
    expect(c.instagram?.url).toBe("https://www.instagram.com/zivan.pk/");
  });
  it("falls back to the environment until shop info is saved, ignoring malformed values", () => {
    expect(contactFrom(parseShop(undefined, { whatsapp: "0300 1234567", email: "hello@zivan.pk" })).whatsapp?.e164).toBe("+923001234567");
    expect(contactFrom(parseShop(null, { whatsapp: "call us", email: "<script>@x" }))).toMatchObject({ whatsapp: null, email: null });
  });
});

describe("whatsappLink", () => {
  it("builds an encoded wa.me link", () => {
    expect(whatsappLink("+923001234567", "Hi & hello")).toBe("https://wa.me/923001234567?text=Hi+%26+hello");
    expect(whatsappLink("+923001234567")).toBe("https://wa.me/923001234567");
  });
});
