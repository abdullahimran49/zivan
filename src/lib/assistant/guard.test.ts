import { describe, expect, it } from "vitest";
import { cleanReply, FALLBACK_NO_CARDS, FALLBACK_REPLY, guardReply, isShopPath, latinDigits, numbersIn, unbackedNumbers } from "./guard";

describe("numbersIn", () => {
  it("normalises separators, decimals and leading zeros", () => {
    expect(numbersIn("Rs 4,500 or Rs 12,50,000, size 57.0, 16.5 mm, 07 days")).toEqual(["4500", "1250000", "57", "16.5", "7"]);
  });
  it("reads Urdu and Arabic digits", () => {
    expect(latinDigits("۲۵۰ روپے ٣")).toBe("250 روپے 3");
    expect(numbersIn("ڈیلیوری ۲۵۰ روپے")).toEqual(["250"]);
  });
});

describe("unbackedNumbers", () => {
  const tools = [JSON.stringify({ price: "Rs 4,500", delivery: { fee: "Rs 250", days: "2 to 5" } })];
  it("accepts numbers the tools returned, in any format", () => {
    expect(unbackedNumbers("It is Rs 4500 and delivery is Rs 250, 2 to 5 working days.", tools)).toEqual([]);
  });
  it("flags invented prices, discounts and days", () => {
    expect(unbackedNumbers("Now Rs 3,999 with 20% off, delivered in 1 day", tools)).toEqual(["3999", "20"]);
  });
  it("allows small counts and numbers the shopper typed", () => {
    expect(unbackedNumbers("Here are 3 pieces under Rs 6000", [...tools, "kuch 6000 tak dikhao"])).toEqual([]);
  });
  it("reads budgets written as 2k, 5 hazar or 1 lakh", () => {
    expect(unbackedNumbers("Here are earrings under Rs 2,000", ["earings under 2k"])).toEqual([]);
    expect(unbackedNumbers("Rs 5,000 tak", ["5 hazar tak"])).toEqual([]);
    expect(unbackedNumbers("under Rs 1,00,000", ["1 lakh"])).toEqual([]);
  });

  it("does not let one number back a longer one", () => {
    expect(unbackedNumbers("Rs 45", tools)).toEqual(["45"]);
  });
});

describe("cleanReply", () => {
  it("keeps shop links and drops others", () => {
    expect(cleanReply("See [returns](/returns) or [this](https://evil.example/x) at https://evil.example and www.x.com")).toBe("See [returns](/returns) or this at  and");
  });
  it("refuses protocol-relative and script links", () => {
    expect(isShopPath("//evil.example")).toBe(false);
    expect(isShopPath("javascript:alert(1)")).toBe(false);
    expect(isShopPath("/silver/rings?price=5000")).toBe(true);
    expect(isShopPath("/whatsapp")).toBe(false); // a page that does not exist
    expect(isShopPath("/")).toBe(true);
  });
  it("strips HTML and caps the length", () => {
    expect(cleanReply("<b>Hi</b> <script>x</script>there")).toBe("Hi xthere");
    expect(cleanReply("word ".repeat(400), 50).length).toBeLessThanOrEqual(51);
  });
});

describe("guardReply", () => {
  it("shows a backed reply", () => {
    expect(guardReply("Delivery is Rs 250.", ["Rs 250"], false)).toEqual({ text: "Delivery is Rs 250.", blocked: [] });
  });
  it("swaps an unbacked reply for the fallback", () => {
    expect(guardReply("Use code EID for 30% off", [], true)).toEqual({ text: FALLBACK_REPLY, blocked: ["30"] });
    expect(guardReply("Delivery is free in 1 day... actually 4", [], false).text).toBe(FALLBACK_NO_CARDS);
  });
  it("never shows an empty reply", () => {
    expect(guardReply("  ", [], false).text).toBe(FALLBACK_NO_CARDS);
  });
});
