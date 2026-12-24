import { describe, expect, it } from "vitest";
import { chatOpening, contactFrom, isPiecePath, pieceWhatsapp, whatsappLink } from "./contact";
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

describe("pieceWhatsapp", () => {
  it("types the piece's name and address into an order chat and a back-in-stock chat", () => {
    const { order, notify } = pieceWhatsapp("+923001234567", "Halo Band Ring", "https://zivan.pk/silver/rings/halo-band-ring");
    const text = (href: string) => new URL(href).searchParams.get("text");
    expect(new URL(order).origin + new URL(order).pathname).toBe("https://wa.me/923001234567");
    expect(text(order)).toBe("Hello ZIVAN, I would like to order Halo Band Ring: https://zivan.pk/silver/rings/halo-band-ring");
    expect(text(notify)).toBe("Hello ZIVAN, please tell me when Halo Band Ring is back: https://zivan.pk/silver/rings/halo-band-ring");
  });
});

describe("chatOpening", () => {
  const site = "https://zivan.pk";
  it("names the piece's address on a product page, and only there", () => {
    expect(chatOpening("/silver/rings/halo-band-ring", site)).toBe("Hello ZIVAN, I have a question about this piece: https://zivan.pk/silver/rings/halo-band-ring");
    for (const path of ["/", "/silver", "/silver/rings", "/bag", "/order/secret-token/exchange", "/preview/product/abc"]) {
      expect(isPiecePath(path)).toBe(false);
      expect(chatOpening(path, site)).toBe("Hello ZIVAN, I have a question.");
    }
  });
  it("fits the help pages", () => {
    expect(chatOpening("/size-guide", site)).toContain("find my size");
    for (const path of ["/track", "/returns", "/shipping"]) expect(chatOpening(path, site)).toContain("about my order");
  });
});
