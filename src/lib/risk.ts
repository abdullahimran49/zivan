/**
 * Order risk for cash on delivery (plan v2, "Fraud and fake-order controls"): a score from 0 to 100
 * worked out when the order is placed, from the phone number's history, repeat orders, the address
 * and the order's value. High-risk orders are flagged for staff, never blocked; the COD rules
 * (store-settings) decide when an advance delivery fee is asked for. Pure, so checkout, the
 * dashboard and the tests share one set of rules.
 */

export type RiskInput = {
  /** Parcels this number refused at the door before. */
  refused: number;
  /** Earlier orders the customer cancelled, or that were cancelled because nobody could reach them. */
  cancelled: number;
  /** Earlier orders delivered to this number. */
  delivered: number;
  /** Other orders from this number still waiting for confirmation, placed in the last 24 hours. */
  openOrders: number;
  /** The first address line as typed. */
  line1: string;
  /** Area or neighbourhood, if given. */
  area?: string | null;
  totalMinor: number;
};

export type RiskLevel = "low" | "medium" | "high";
export type Risk = { score: number; level: RiskLevel; reasons: string[] };

export const RISK_RULES = {
  /** Scores at or above these are medium / high. */
  mediumFrom: 30,
  highFrom: 60,
  perRefusal: 35,
  maxRefusals: 70,
  perCancellation: 10,
  maxCancellations: 20,
  perOpenOrder: 15,
  maxOpenOrders: 30,
  firstOrder: 10,
  /** No house or street number in the address. */
  noNumber: 10,
  noArea: 5,
  /** Large orders: more is at stake if the parcel comes back. */
  bigOrderMinor: 15_000_00,
  bigOrder: 10,
  veryBigOrderMinor: 30_000_00,
  veryBigOrder: 20,
  /** Each earlier delivery takes this much off. */
  perDelivery: 10,
} as const;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function levelFor(score: number): RiskLevel {
  if (score >= RISK_RULES.highFrom) return "high";
  if (score >= RISK_RULES.mediumFrom) return "medium";
  return "low";
}

export const riskLabels: Record<RiskLevel, string> = { low: "Low risk", medium: "Medium risk", high: "High risk" };

/** The order's risk, with the reasons staff see next to it. */
export function scoreOrder(input: RiskInput): Risk {
  const r = RISK_RULES;
  const reasons: string[] = [];
  let score = 0;
  const add = (points: number, reason: string) => {
    if (points <= 0) return;
    score += points;
    reasons.push(reason);
  };

  add(Math.min(input.refused * r.perRefusal, r.maxRefusals), `Refused ${plural(input.refused, "parcel", "parcels")} before`);
  add(Math.min(input.cancelled * r.perCancellation, r.maxCancellations), `${plural(input.cancelled, "earlier order", "earlier orders")} cancelled`);
  add(Math.min(input.openOrders * r.perOpenOrder, r.maxOpenOrders), `${plural(input.openOrders, "other order", "other orders")} waiting from this number today`);
  const finished = input.delivered + input.refused + input.cancelled;
  if (finished === 0) add(r.firstOrder, "First order from this number");
  if (!/\d/.test(input.line1)) add(r.noNumber, "No house or street number in the address");
  if (!input.area?.trim()) add(r.noArea, "No area given");
  if (input.totalMinor >= r.veryBigOrderMinor) add(r.veryBigOrder, "Very large order");
  else if (input.totalMinor >= r.bigOrderMinor) add(r.bigOrder, "Large order");

  if (input.delivered > 0) {
    const off = input.delivered * r.perDelivery;
    score -= off;
    reasons.push(`${plural(input.delivered, "earlier order", "earlier orders")} delivered`);
  }

  score = Math.max(0, Math.min(100, score));
  return { score, level: levelFor(score), reasons };
}

/** What the COD rules need to decide on an advance. */
export type AdvanceRules = {
  /** The advance asked for, in paisa. 0 switches advances off. */
  advanceFeeMinor: number;
  /** Risk score from which an advance is asked for. Above 100 never. */
  advanceFromScore: number;
  /** Silver pieces worth at least this much in one order ask for an advance. 0 never. */
  advanceSilverFromMinor: number;
};

/**
 * The advance delivery fee for an order, in paisa: asked for high-risk orders and large Silver
 * orders, never more than the order's total. It is part of the total (paid before dispatch by bank
 * transfer or wallet), so the cash to collect drops by the same amount.
 */
export function advanceFor(order: { score: number; silverSubtotalMinor: number; totalMinor: number }, rules: AdvanceRules): { advanceMinor: number; reason: string | null } {
  if (rules.advanceFeeMinor <= 0 || order.totalMinor <= 0) return { advanceMinor: 0, reason: null };
  const reason =
    order.score >= rules.advanceFromScore
      ? "High-risk order"
      : rules.advanceSilverFromMinor > 0 && order.silverSubtotalMinor >= rules.advanceSilverFromMinor
        ? "Large Silver order"
        : null;
  return reason ? { advanceMinor: Math.min(rules.advanceFeeMinor, order.totalMinor), reason } : { advanceMinor: 0, reason: null };
}
