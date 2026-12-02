import { describe, expect, it } from "vitest";
import { formatPKR, rupees, silverPrice } from "./money";

describe("formatPKR", () => {
  it("formats integer paisa as whole rupees with grouping", () => {
    expect(formatPKR(249900)).toBe("Rs 2,499");
    expect(formatPKR(rupees(24500))).toBe("Rs 24,500");
    expect(formatPKR(rupees(124500))).toBe("Rs 124,500");
    expect(formatPKR(0)).toBe("Rs 0");
  });

  it("refuses anything that is not integer paisa", () => {
    expect(() => formatPKR(24.99)).toThrow(/integer paisa/);
    expect(() => formatPKR(Number.NaN)).toThrow();
  });
});

describe("rupees", () => {
  it("converts whole and fractional rupees to integer paisa", () => {
    expect(rupees(4950)).toBe(495000);
    expect(rupees(0.1 + 0.2)).toBe(30);
    expect(Number.isInteger(rupees(19.99))).toBe(true);
  });
});

describe("silverPrice", () => {
  // Rate 30,000 paisa (Rs 300) per gram.
  const rate = rupees(300);

  it("prices weight x rate plus making charge", () => {
    // 10 g x Rs 300 = Rs 3,000, + Rs 1,000 making = Rs 4,000 (already a multiple of 50)
    expect(silverPrice(10_000, rate, rupees(1000))).toBe(rupees(4000));
  });

  it("rounds up to the next Rs 50, never down", () => {
    // 3.2 g x Rs 300 = Rs 960, + Rs 1,000 = Rs 1,960 -> Rs 2,000
    expect(silverPrice(3_200, rate, rupees(1000))).toBe(rupees(2000));
    // One paisa over a step still moves up
    expect(silverPrice(0, rate, rupees(1950) + 1)).toBe(rupees(2000));
  });

  it("always returns integer paisa", () => {
    const price = silverPrice(3_333, rupees(287.37), rupees(1234));
    expect(Number.isInteger(price)).toBe(true);
    expect(price % rupees(50)).toBe(0);
  });
});
