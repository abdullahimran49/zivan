import { describe, expect, it } from "vitest";
import { advanceFor, levelFor, RISK_RULES, scoreOrder, type RiskInput } from "./risk";

const base: RiskInput = { refused: 0, cancelled: 0, delivered: 2, openOrders: 0, line1: "House 12, Street 4", area: "DHA Phase 5", totalMinor: 3_000_00 };

describe("scoreOrder", () => {
  it("scores a returning customer with a full address as low risk", () => {
    expect(scoreOrder(base)).toMatchObject({ score: 0, level: "low" });
  });

  it("counts a first order, a missing house number and a missing area", () => {
    const risk = scoreOrder({ ...base, delivered: 0, line1: "Near the big mosque", area: "" });
    expect(risk.score).toBe(RISK_RULES.firstOrder + RISK_RULES.noNumber + RISK_RULES.noArea);
    expect(risk.reasons).toEqual(["First order from this number", "No house or street number in the address", "No area given"]);
    expect(risk.level).toBe("low");
  });

  it("makes two refusals high risk on their own, and caps them", () => {
    expect(scoreOrder({ ...base, delivered: 0, refused: 2 })).toMatchObject({ score: 70, level: "high" });
    expect(scoreOrder({ ...base, delivered: 0, refused: 5 }).score).toBe(70);
    expect(scoreOrder({ ...base, delivered: 0, refused: 1 }).reasons[0]).toBe("Refused 1 parcel before");
  });

  it("adds repeat open orders and cancellations, within their caps", () => {
    const risk = scoreOrder({ ...base, delivered: 0, cancelled: 4, openOrders: 3 });
    expect(risk.score).toBe(RISK_RULES.maxCancellations + RISK_RULES.maxOpenOrders);
    expect(risk.reasons).toContain("3 other orders waiting from this number today");
  });

  it("adds points for large and very large orders, but not both", () => {
    const first = RISK_RULES.firstOrder;
    expect(scoreOrder({ ...base, delivered: 0, totalMinor: RISK_RULES.bigOrderMinor }).score).toBe(first + RISK_RULES.bigOrder);
    expect(scoreOrder({ ...base, delivered: 0, totalMinor: RISK_RULES.veryBigOrderMinor }).score).toBe(first + RISK_RULES.veryBigOrder);
  });

  it("lets earlier deliveries offset other signals, never below zero, never above 100", () => {
    expect(scoreOrder({ ...base, delivered: 1, refused: 1 }).score).toBe(RISK_RULES.perRefusal - RISK_RULES.perDelivery);
    expect(scoreOrder({ ...base, delivered: 20, openOrders: 1 }).score).toBe(0);
    const worst = scoreOrder({ refused: 9, cancelled: 9, delivered: 0, openOrders: 9, line1: "x", area: null, totalMinor: 99_000_00 });
    expect(worst.score).toBe(100);
  });
});

describe("levelFor", () => {
  it("uses the medium and high thresholds", () => {
    expect(levelFor(RISK_RULES.mediumFrom - 1)).toBe("low");
    expect(levelFor(RISK_RULES.mediumFrom)).toBe("medium");
    expect(levelFor(RISK_RULES.highFrom)).toBe("high");
  });
});

describe("advanceFor", () => {
  const rules = { advanceFeeMinor: 250_00, advanceFromScore: 60, advanceSilverFromMinor: 25_000_00 };

  it("asks high-risk orders for the advance", () => {
    expect(advanceFor({ score: 60, silverSubtotalMinor: 0, totalMinor: 2_000_00 }, rules)).toEqual({ advanceMinor: 250_00, reason: "High-risk order" });
  });

  it("asks large Silver orders for the advance", () => {
    expect(advanceFor({ score: 0, silverSubtotalMinor: 25_000_00, totalMinor: 25_250_00 }, rules)).toEqual({ advanceMinor: 250_00, reason: "Large Silver order" });
  });

  it("asks nothing of other orders, or when advances are off", () => {
    expect(advanceFor({ score: 59, silverSubtotalMinor: 24_999_00, totalMinor: 30_000_00 }, rules).advanceMinor).toBe(0);
    expect(advanceFor({ score: 90, silverSubtotalMinor: 0, totalMinor: 2_000_00 }, { ...rules, advanceFeeMinor: 0 }).advanceMinor).toBe(0);
    expect(advanceFor({ score: 0, silverSubtotalMinor: 99_000_00, totalMinor: 99_000_00 }, { ...rules, advanceSilverFromMinor: 0 }).advanceMinor).toBe(0);
  });

  it("never asks for more than the order's total", () => {
    expect(advanceFor({ score: 80, silverSubtotalMinor: 0, totalMinor: 100_00 }, rules).advanceMinor).toBe(100_00);
  });
});
