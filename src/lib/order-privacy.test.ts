import { describe, expect, it } from "vitest";
import { addressHidden, maskPkMobile, shownPhone } from "./order-privacy";

const now = new Date("2026-12-24T10:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);

describe("order link privacy", () => {
  it("masks the middle of the mobile number", () => {
    expect(maskPkMobile("+923001234567")).toBe("0300 ••••567");
    expect(maskPkMobile("")).toBe("your number");
  });

  it("shows the whole number only straight after checkout", () => {
    const shipPhone = "+923001234567";
    expect(shownPhone({ shipPhone, createdAt: new Date(now.getTime() - 5 * 60_000) }, now)).toBe("0300 1234567");
    expect(shownPhone({ shipPhone, createdAt: new Date(now.getTime() - 30 * 60_000) }, now)).toBe("0300 ••••567");
  });

  it("hides the address 30 days after delivery, counted from the delivery", () => {
    expect(addressHidden({ status: "DELIVERED", createdAt: ago(60), deliveredAt: ago(29) }, now)).toBe(false);
    expect(addressHidden({ status: "DELIVERED", createdAt: ago(60), deliveredAt: ago(30) }, now)).toBe(true);
    expect(addressHidden({ status: "CASH_RECEIVED", createdAt: ago(60), deliveredAt: ago(31) }, now)).toBe(true);
  });

  it("hides it on closed orders too, and never on one still under way", () => {
    expect(addressHidden({ status: "CANCELLED", createdAt: ago(31), deliveredAt: null }, now)).toBe(true);
    expect(addressHidden({ status: "RETURNED_TO_ORIGIN", createdAt: ago(5), deliveredAt: undefined }, now)).toBe(false);
    expect(addressHidden({ status: "IN_TRANSIT", createdAt: ago(90), deliveredAt: null }, now)).toBe(false);
  });
});
