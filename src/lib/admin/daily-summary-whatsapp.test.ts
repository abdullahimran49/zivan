import { describe, expect, it } from "vitest";
import type { DailySummary } from "./daily-summary-email";
import { changeText, summaryRecipients, summaryTemplateValues } from "./daily-summary-whatsapp";

const day: DailySummary = {
  day: "2026-12-15",
  sales: 2_354_000,
  salesBefore: 1_681_400,
  orders: 13,
  ordersBefore: 9,
  cancelled: 1,
  returned: 0,
  top: [{ name: "Zara Hoops", units: 7, sales: 1_295_000 }, { name: "Ghungroo\nAnklet", units: 3, sales: 375_000 }],
  toConfirm: 4,
  overdue: 1,
  toPack: 2,
  toBook: 1,
  soldOut: 1,
  runningLow: 3,
  cashPending: { orders: 5, amount: 1_050_000 },
};

describe("the daily summary on WhatsApp", () => {
  it("fills the eight template values in order, one line each, no customer details", () => {
    expect(summaryTemplateValues(day)).toEqual([
      "Tue, 15 Dec",
      "13",
      "Rs 23,540 (+40% on yesterday)",
      "Zara Hoops × 7, Ghungroo Anklet × 3",
      "4",
      "3",
      "1 sold out, 3 running low",
      "Rs 10,500 on 5 orders",
    ]);
  });

  it("says plainly when nothing sold or nothing changed", () => {
    const quiet = summaryTemplateValues({ ...day, sales: 0, salesBefore: 0, orders: 0, top: [] });
    expect(quiet[2]).toBe("Rs 0 (no change)");
    expect(quiet[3]).toBe("nothing sold yet");
    expect(changeText(500, 0)).toBe("new today");
    expect(changeText(80, 100)).toBe("−20% on yesterday");
  });

  it("reads Owners' numbers from the setting, dropping anything that is not a Pakistani mobile", () => {
    expect(summaryRecipients("0300 1234567, +92 301 7654321,  not a number, 0300-1234567")).toEqual(["+923001234567", "+923017654321"]);
    expect(summaryRecipients(undefined)).toEqual([]);
  });
});
