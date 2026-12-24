import { formatPKR } from "@/lib/money";

/**
 * Exchanges and refunds (plan v2, v1 scope): the rules, pure so pages, actions and tests share them.
 *
 * Flow: the customer asks from Track order within the exchange window (or staff record a request
 * made on WhatsApp) → staff approve and book the reverse pickup, or reject → the piece arrives and is
 * checked; sellable pieces go back in stock → settled by a refund (paid by bank or wallet, logged
 * with proof) or a replacement order. Client defaults: D4 window 7 days from delivery; D12 earrings
 * exchangeable; O5 refunds by bank or wallet with proof; O8 ZIVAN pays delivery when the piece was
 * faulty or wrong, otherwise the customer pays the flat delivery fee once; O9 a dearer replacement
 * is paid in cash on delivery, a cheaper one gets the difference refunded.
 */

export const EXCHANGE_RULES = {
  /** Days after delivery a customer may ask (client question D4). */
  windowDays: 7,
  /** Longest text a customer may type. */
  maxReason: 500,
  maxWanted: 200,
} as const;

export const reasonCodes = ["WRONG_SIZE", "FAULTY", "WRONG_ITEM", "CHANGED_MIND", "OTHER"] as const;
export type ReasonCode = (typeof reasonCodes)[number];
export const reasonLabels: Record<ReasonCode, string> = {
  WRONG_SIZE: "It does not fit",
  FAULTY: "It arrived damaged or faulty",
  WRONG_ITEM: "I received the wrong piece",
  CHANGED_MIND: "I changed my mind",
  OTHER: "Something else",
};
/** ZIVAN's mistake: ZIVAN pays the delivery both ways (O8). */
export const shopAtFault = (reason: ReasonCode) => reason === "FAULTY" || reason === "WRONG_ITEM";

export const exchangeStatuses = ["REQUESTED", "APPROVED", "RECEIVED", "COMPLETED", "REJECTED"] as const;
export type ExchangeStatus = (typeof exchangeStatuses)[number];
export const exchangeStatusLabels: Record<ExchangeStatus, string> = {
  REQUESTED: "Requested",
  APPROVED: "Pickup booked",
  RECEIVED: "Received back",
  COMPLETED: "Done",
  REJECTED: "Declined",
};
/** Still being worked on: an order has at most one of these at a time. */
export const openStatuses: readonly ExchangeStatus[] = ["REQUESTED", "APPROVED", "RECEIVED"];

export const exchangeQueues = {
  requested: { label: "To decide", statuses: ["REQUESTED"] },
  approved: { label: "Coming back", statuses: ["APPROVED"] },
  received: { label: "To settle", statuses: ["RECEIVED"] },
  done: { label: "Done", statuses: ["COMPLETED"] },
  rejected: { label: "Declined", statuses: ["REJECTED"] },
} as const satisfies Record<string, { label: string; statuses: readonly ExchangeStatus[] }>;
export type ExchangeQueue = keyof typeof exchangeQueues;
export const isExchangeQueue = (v: unknown): v is ExchangeQueue => typeof v === "string" && Object.hasOwn(exchangeQueues, v);

export const refundMethods = ["BANK", "JAZZCASH", "EASYPAISA", "RAAST", "OTHER"] as const;
export type RefundMethod = (typeof refundMethods)[number];
export const refundMethodLabels: Record<RefundMethod, string> = { BANK: "Bank transfer", JAZZCASH: "JazzCash", EASYPAISA: "Easypaisa", RAAST: "Raast", OTHER: "Other" };

const DAY = 86_400_000;

/** Whether the customer can still ask, and until when. Staff may record a request after it closes. */
export function exchangeWindow(deliveredAt: Date | null, now = new Date()) {
  if (!deliveredAt) return { open: false, closesAt: null };
  const closesAt = new Date(deliveredAt.getTime() + EXCHANGE_RULES.windowDays * DAY);
  return { open: now.getTime() < closesAt.getTime() && now.getTime() >= deliveredAt.getTime(), closesAt };
}

/**
 * What the returned pieces were paid for: their line prices less their share of any order-level
 * discount, rounded down to the paisa (never credits more than was paid). Integer maths in BigInt.
 */
export function creditFor(lines: { unitPriceMinor: number; quantity: number }[], order: { subtotalMinor: number; discountMinor: number }) {
  const value = lines.reduce((s, l) => s + BigInt(l.unitPriceMinor) * BigInt(l.quantity), BigInt(0));
  if (order.subtotalMinor <= 0) return 0;
  const paid = BigInt(Math.max(0, order.subtotalMinor - order.discountMinor));
  return Number((value * paid) / BigInt(order.subtotalMinor));
}

/** How many of each order line can still be asked for (lines already in an exchange that was not declined are taken). */
export function requestable(items: { id: string; quantity: number }[], taken: { orderItemId: string; quantity: number }[]) {
  const used = new Map<string, number>();
  for (const t of taken) used.set(t.orderItemId, (used.get(t.orderItemId) ?? 0) + t.quantity);
  return new Map(items.map((i) => [i.id, Math.max(0, i.quantity - (used.get(i.id) ?? 0))]));
}

export type RequestInput = { quantities: Record<string, number>; reasonCode: unknown; reason: unknown; isRefund: unknown; wanted: unknown };
export type ParsedRequest = { items: { orderItemId: string; quantity: number }[]; reasonCode: ReasonCode; reason: string; isRefund: boolean; wanted: string | null };
export type RequestErrors = Partial<Record<"items" | "reasonCode" | "reason" | "wanted", string>>;

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max) : "");

/** Checks a request against what can still be asked for. Quantities for unknown lines are refused, not ignored. */
export function parseRequest(input: RequestInput, available: Map<string, number>): { ok: true; value: ParsedRequest } | { ok: false; errors: RequestErrors } {
  const errors: RequestErrors = {};
  const items: ParsedRequest["items"] = [];
  for (const [id, qty] of Object.entries(input.quantities)) {
    if (!Number.isInteger(qty) || qty < 0) {
      errors.items = "Choose how many of each piece.";
      continue;
    }
    if (qty === 0) continue;
    const left = available.get(id);
    if (left === undefined) errors.items = "Choose pieces from this order.";
    else if (qty > left) errors.items = left === 0 ? "A piece you chose is already in an exchange." : `You can choose at most ${left} of a piece.`;
    else items.push({ orderItemId: id, quantity: qty });
  }
  if (items.length === 0 && !errors.items) errors.items = "Choose at least one piece.";
  const reasonCode = (reasonCodes as readonly unknown[]).includes(input.reasonCode) ? (input.reasonCode as ReasonCode) : null;
  if (!reasonCode) errors.reasonCode = "Choose a reason.";
  const reason = clean(input.reason, EXCHANGE_RULES.maxReason);
  if ((reasonCode === "FAULTY" || reasonCode === "OTHER" || reasonCode === "WRONG_ITEM") && reason.length < 5) errors.reason = "Tell us a little about what happened.";
  const isRefund = input.isRefund === true || input.isRefund === "refund";
  const wanted = clean(input.wanted, EXCHANGE_RULES.maxWanted);
  if (!isRefund && wanted.length < 2) errors.wanted = "Tell us the size or piece you would like instead.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { items, reasonCode: reasonCode!, reason: reason || reasonLabels[reasonCode!], isRefund, wanted: isRefund ? null : wanted } };
}

/**
 * Who owes whom once the piece is back. Refund: the credit less the customer's delivery fee (never
 * below zero: the customer is never asked to pay to get a refund). Exchange: the replacement plus
 * the fee less the credit; positive is collected in cash on delivery, negative is refunded.
 */
export function settlement(e: { isRefund: boolean; creditMinor: number; feeMinor: number; replacementMinor?: number }) {
  if (e.isRefund) return { customerPays: 0, refund: Math.max(0, e.creditMinor - e.feeMinor) };
  const balance = (e.replacementMinor ?? 0) + e.feeMinor - e.creditMinor;
  return balance >= 0 ? { customerPays: balance, refund: 0 } : { customerPays: 0, refund: -balance };
}

export const TRACKING_PATTERN = /^[A-Za-z0-9-]{4,40}$/;

/** Checks the refund staff are logging. `maxMinor` is the most that may go back (the credit). */
export function checkRefund(input: { amountMinor: number; method: unknown; reference: unknown }, maxMinor: number) {
  if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) return "Enter the amount sent, in rupees.";
  if (input.amountMinor > maxMinor) return `That is more than is owed: at most ${formatPKR(maxMinor)}.`;
  if (!(refundMethods as readonly unknown[]).includes(input.method)) return "Choose how the money was sent.";
  const ref = clean(input.reference, 80);
  if (ref.length < 3) return "Enter the transaction ID or reference from the transfer.";
  return null;
}

/** Rupees as typed ("1,850" or "1850.50") to paisa; null when it is not a plain amount. */
export function rupeesToPaisa(value: unknown) {
  if (typeof value !== "string") return null;
  const v = value.replace(/[,\s]/g, "").replace(/^rs\.?/i, "");
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(v)) return null;
  const [whole, frac = ""] = v.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}
