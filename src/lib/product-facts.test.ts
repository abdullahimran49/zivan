import { describe, expect, it } from "vitest";
import { careText, deliverySentence, materialPromise, productFacts } from "./product-facts";
import { defaultDelivery, shopperDelivery } from "./store-settings";

const none = { purity: null, dimensions: null, careNotes: null, inTheBox: null };

describe("materialPromise", () => {
  it("says nickel-free only when the piece is marked nickel-free", () => {
    expect(materialPromise("fashion", { metal: "Brass", nickelFree: false }, none)).toBeNull();
    expect(materialPromise("fashion", { metal: "Brass", nickelFree: true }, none)?.title).toBe("Nickel-free");
  });
  it("says 925 only when the saved purity, or else the metal, says so", () => {
    expect(materialPromise("silver", { metal: "Silver", nickelFree: false }, { purity: "925" })?.title).toBe("925 sterling silver");
    expect(materialPromise("silver", { metal: "925 Sterling Silver", nickelFree: false }, none)?.title).toBe("925 sterling silver");
    expect(materialPromise("silver", { metal: "Silver", nickelFree: false }, none)).toBeNull();
    expect(materialPromise("silver", { metal: "925 Sterling Silver", nickelFree: false }, { purity: "800" })).toBeNull();
    expect(materialPromise("fashion", { metal: "925 silver-plated brass", nickelFree: false }, none)).toBeNull();
  });
});

describe("saved details", () => {
  it("treat blank boxes as empty", () => {
    expect(productFacts({ purity: " ", dimensions: " Drop 32 mm ", careNotes: "", inTheBox: null })).toEqual({ ...none, dimensions: "Drop 32 mm" });
  });
  it("use the piece's own care notes before the general advice", () => {
    expect(careText("silver", { careNotes: "Do not polish." })).toBe("Do not polish.");
    expect(careText("silver", none)).toContain("tarnish");
    expect(careText("fashion", none)).toContain("perfume");
  });
});

describe("deliverySentence", () => {
  const standard = shopperDelivery(defaultDelivery);
  it("reads the live settings", () => {
    expect(deliverySentence(standard)).toBe("Delivered in 2 to 5 working days across Pakistan. Delivery costs Rs 250 anywhere in Pakistan. Orders of Rs 5,000 or more are delivered free.");
  });
  it("covers zones with their own fee and days", () => {
    const zoned = { ...standard, zones: [{ cities: ["Lahore"], feeMinor: 150_00, days: { min: 1, max: 2 } }] };
    expect(deliverySentence(zoned)).toBe(
      "Delivered in 1 to 5 working days across Pakistan, depending on your city. Delivery costs Rs 150 in Lahore, and Rs 250 everywhere else. Orders of Rs 5,000 or more are delivered free.",
    );
  });
  it("says delivery is free when every order is", () => {
    expect(deliverySentence({ ...standard, standardDays: { min: 1, max: 1 }, freeOverMinor: 0 })).toBe("Delivered in 1 working day across Pakistan. Delivery is free.");
  });
});
