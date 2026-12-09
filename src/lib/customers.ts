/**
 * Customer rules (plan v2: list, order history, total spent, delivery success rate, tags VIP / repeat / risky).
 * Pure, so the dashboard, the CSV export and the tests agree. Money is integer paisa.
 */
import { ORDER_RULES } from "@/lib/admin/order-flow";

export type OrderOutcome = "delivered" | "refused" | "cancelled" | "open";

/** What an order status means for a customer's record. */
export function outcomeOf(status: string): OrderOutcome {
  switch (status) {
    case "DELIVERED":
    case "CASH_RECEIVED":
      return "delivered";
    case "RETURNED_TO_ORIGIN":
      return "refused";
    case "CANCELLED":
      return "cancelled";
    default:
      return "open";
  }
}

export const CUSTOMER_RULES = {
  /** Delivered orders that make a customer "Repeat". */
  repeatOrders: 2,
  /** Spent on delivered orders (paisa) that makes a customer "VIP": Rs 50,000. */
  vipSpentMinor: 50_000_00,
  /** Or this many delivered orders. */
  vipOrders: 5,
  /** Below this delivery success rate (with enough finished orders) a customer is "Risky". */
  riskySuccessBelow: 0.5,
  /** Finished (delivered or refused) orders needed before the success rate counts. */
  riskyMinFinished: 2,
} as const;

/** Tags the shop works out by itself. Staff tags sit alongside these. */
export const AUTO_TAGS = ["VIP", "Repeat", "Risky"] as const;
export type AutoTag = (typeof AUTO_TAGS)[number];

export type CustomerFigures = {
  /** Orders placed, whatever happened to them. */
  orders: number;
  delivered: number;
  refused: number;
  cancelled: number;
  open: number;
  /** Total of delivered orders, in paisa. */
  spentMinor: number;
  refusalCount: number;
  codBlocked: boolean;
};

/** Delivered out of finished (delivered + refused) orders, or null while nothing has finished. */
export function successRate(f: Pick<CustomerFigures, "delivered" | "refused">): number | null {
  const finished = f.delivered + f.refused;
  return finished === 0 ? null : f.delivered / finished;
}

export function successText(f: Pick<CustomerFigures, "delivered" | "refused">): string {
  const rate = successRate(f);
  if (rate === null) return "No finished orders";
  return `${Math.round(rate * 100)}% (${f.delivered} of ${f.delivered + f.refused})`;
}

export function autoTags(f: CustomerFigures, rules = CUSTOMER_RULES): AutoTag[] {
  const tags: AutoTag[] = [];
  if (f.spentMinor >= rules.vipSpentMinor || f.delivered >= rules.vipOrders) tags.push("VIP");
  if (f.delivered >= rules.repeatOrders) tags.push("Repeat");
  const rate = successRate(f);
  const lowRate = rate !== null && f.delivered + f.refused >= rules.riskyMinFinished && rate < rules.riskySuccessBelow;
  if (f.codBlocked || f.refusalCount >= ORDER_RULES.refusalsToBlock - 1 || lowRate) tags.push("Risky");
  return tags;
}

/** Tags a customer shows: the shop's own first, then staff tags, without repeats (case ignored). */
export function allTags(f: CustomerFigures, staffTags: readonly string[]): string[] {
  const out: string[] = [...autoTags(f)];
  const seen = new Set(out.map((t) => t.toLowerCase()));
  for (const tag of staffTags) {
    const key = tag.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(tag);
    }
  }
  return out;
}

export const TAG_LIMITS = { maxTags: 10, maxLength: 24 } as const;
const TAG_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} '&-]*$/u;

/**
 * Reads the staff tags typed in the dashboard (comma separated). Automatic tags cannot be set by
 * hand, so a customer is never marked VIP or Risky without the numbers behind it.
 */
export function parseStaffTags(raw: string): { tags: string[] } | { error: string } {
  const tags: string[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(",")) {
    const tag = part.normalize("NFC").replace(/\s+/g, " ").trim();
    if (!tag) continue;
    if (tag.length > TAG_LIMITS.maxLength) return { error: `Keep each tag under ${TAG_LIMITS.maxLength + 1} characters.` };
    if (!TAG_PATTERN.test(tag)) return { error: "Tags may use letters, numbers, spaces, ' & and -." };
    const key = tag.toLowerCase();
    if ((AUTO_TAGS as readonly string[]).some((t) => t.toLowerCase() === key)) return { error: `"${tag}" is worked out by the shop; it cannot be set by hand.` };
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
  }
  if (tags.length > TAG_LIMITS.maxTags) return { error: `Use at most ${TAG_LIMITS.maxTags} tags.` };
  return { tags };
}

export const CUSTOMER_SORTS = ["recent", "spent", "orders", "name"] as const;
export type CustomerSort = (typeof CUSTOMER_SORTS)[number];

export const CUSTOMER_FILTERS = ["all", "vip", "repeat", "risky", "blocked"] as const;
export type CustomerFilter = (typeof CUSTOMER_FILTERS)[number];

export type CustomerQuery = { q: string; filter: CustomerFilter; sort: CustomerSort; page: number; tag: string | null };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** Reads the list's address bar strictly: anything unknown falls back to the default. */
export function parseCustomerQuery(params: Record<string, string | string[] | undefined>): CustomerQuery {
  const q = one(params.q).normalize("NFC").replace(/\s+/g, " ").trim().slice(0, 60);
  const filter = (CUSTOMER_FILTERS as readonly string[]).includes(one(params.filter)) ? (one(params.filter) as CustomerFilter) : "all";
  const sort = (CUSTOMER_SORTS as readonly string[]).includes(one(params.sort)) ? (one(params.sort) as CustomerSort) : "recent";
  const pageRaw = one(params.page);
  const page = /^[1-9]\d{0,3}$/.test(pageRaw) ? Number(pageRaw) : 1;
  const tagRaw = one(params.tag).trim();
  const tag = tagRaw && tagRaw.length <= TAG_LIMITS.maxLength && TAG_PATTERN.test(tagRaw) ? tagRaw : null;
  return { q, filter, sort, page, tag };
}

/** Digits a search may match in a phone number: "0300 1234567" and "+92 300…" both find +92300…. */
export function phoneDigits(q: string): string | null {
  const digits = q.replace(/[\s()+-]/g, "");
  if (!/^\d{4,13}$/.test(digits)) return null;
  return digits.startsWith("0") ? `92${digits.slice(1)}` : digits;
}

