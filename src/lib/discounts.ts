import { z } from "zod";
import { formatPKR } from "./money";
import { HIDDEN_CHARACTERS } from "./text-rules";

/**
 * Discounts (plan v2, "Discounts": codes, automatic sales, set pricing, first-order offer; the
 * free-delivery size lives in delivery settings). Pure, so checkout, the server and the dashboard
 * share one set of rules.
 *
 * One discount per order: of the automatic sales that apply and the code the shopper typed, the one
 * that saves the shopper most. Kinds:
 *   PERCENT        a share off the pieces it covers
 *   FIXED_AMOUNT   rupees off the pieces it covers (never more than they cost)
 *   BUNDLE         set price: any N covered pieces for a fixed price (value: the set's price)
 *   FREE_SHIPPING  the delivery fee waived
 * A discount covers every piece, one line, or one collection.
 */

export const DISCOUNT_KINDS = ["PERCENT", "FIXED_AMOUNT", "BUNDLE", "FREE_SHIPPING"] as const;
export type DiscountKind = (typeof DISCOUNT_KINDS)[number];

export const KIND_LABELS: Record<DiscountKind, string> = {
  PERCENT: "Percentage off",
  FIXED_AMOUNT: "Rupees off",
  BUNDLE: "Set price",
  FREE_SHIPPING: "Free delivery",
};

export const DISCOUNT_LIMITS = {
  name: 60,
  code: 20,
  /** 90% at most: a 100% code is a giveaway typed by mistake. */
  maxPercentBps: 90_00,
  maxFixedMinor: 1_000_000_00,
  maxMinSubtotalMinor: 10_000_000_00,
  maxQuantity: 20,
  maxUsage: 1_000_000,
  /** Automatic sales switched on at once: checkout weighs every one, so the number is bounded here. */
  maxAutomatic: 20,
} as const;

/** Codes are letters, numbers and dashes, stored upper case: "eid25" and "EID25" are one code. */
export const CODE_PATTERN = /^[A-Z0-9](?:[A-Z0-9-]{1,18}[A-Z0-9])$/;
export const normaliseCode = (input: string) => input.trim().toUpperCase().replace(/\s+/g, "");
export const isCode = (code: string) => code.length <= DISCOUNT_LIMITS.code && CODE_PATTERN.test(code);

/** What the rules need to price a discount. */
export type DiscountRule = {
  id: string;
  name: string;
  code: string | null;
  kind: DiscountKind;
  value: number;
  minSubtotalMinor: number | null;
  minQuantity: number | null;
  /** Percentages only: the most it takes off, in paisa. */
  maxDiscountMinor: number | null;
};

/** A discount as the shopper's browser gets it: the rule and which pieces in this bag it covers. */
export type ShopperDiscount = DiscountRule & { covers: string[] };

export type BagLine = { variantId: string; priceMinor: number; quantity: number };

/** Basis points as a percentage: 1500 -> "15%", 1250 -> "12.5%". */
export const percentText = (bps: number) => `${(bps / 100).toLocaleString("en-PK", { maximumFractionDigits: 2 })}%`;

const share = (minor: number, bps: number) => Math.floor((minor * bps) / 10_000);
/** A percentage of the covered pieces, never more than they cost or than the discount's cap. */
const percentOff = (d: Pick<DiscountRule, "value" | "maxDiscountMinor">, coveredMinor: number) =>
  Math.min(share(coveredMinor, d.value), coveredMinor, d.maxDiscountMinor ?? Infinity);

/**
 * What "any N for a set price" saves: covered pieces, dearest first, make up whole sets (the shopper
 * gets the most from the offer); each set saves what its pieces cost above the set price. Pieces
 * left over, short of a set, pay their own price.
 */
export function setSaving(covered: BagLine[], need: number, setMinor: number) {
  const units = covered.flatMap((l) => Array.from({ length: Math.min(l.quantity, 1000) }, () => l.priceMinor)).sort((a, b) => b - a);
  let saving = 0;
  for (let i = 0; i + need <= units.length; i += need) {
    const sum = units.slice(i, i + need).reduce((t, p) => t + p, 0);
    saving += Math.max(0, sum - setMinor);
  }
  return saving;
}

export type Priced =
  | { ok: true; itemsMinor: number; shippingOffMinor: number }
  | { ok: false; reason: string };

/**
 * What one discount saves on a bag, or why it does not apply. `shippingMinor` is the delivery fee
 * the bag would pay (after any free-delivery size).
 */
export function priceDiscount(d: ShopperDiscount, lines: BagLine[], shippingMinor: number): Priced {
  const subtotal = lines.reduce((s, l) => s + l.priceMinor * l.quantity, 0);
  const covered = lines.filter((l) => d.covers.includes(l.variantId));
  const coveredMinor = covered.reduce((s, l) => s + l.priceMinor * l.quantity, 0);
  const coveredCount = covered.reduce((s, l) => s + l.quantity, 0);

  if (subtotal <= 0) return { ok: false, reason: "Your bag is empty." };
  if (d.minSubtotalMinor != null && subtotal < d.minSubtotalMinor) {
    return { ok: false, reason: `Spend ${formatPKR(d.minSubtotalMinor)} or more to use ${d.code ? "this code" : "this offer"}. Add ${formatPKR(d.minSubtotalMinor - subtotal)} more.` };
  }
  if (d.kind !== "FREE_SHIPPING" && coveredCount === 0) return { ok: false, reason: `${d.code ? "This code is" : "This offer is"} not for the pieces in your bag.` };

  switch (d.kind) {
    case "PERCENT":
      return { ok: true, itemsMinor: percentOff(d, coveredMinor), shippingOffMinor: 0 };
    case "FIXED_AMOUNT":
      return { ok: true, itemsMinor: Math.min(d.value, coveredMinor), shippingOffMinor: 0 };
    case "BUNDLE": {
      const need = d.minQuantity ?? 2;
      if (coveredCount < need) {
        const more = need - coveredCount;
        return { ok: false, reason: `Add ${more} more ${more === 1 ? "piece" : "pieces"} from this offer to get any ${need} for ${formatPKR(d.value)}.` };
      }
      const saving = setSaving(covered, need, d.value);
      if (saving <= 0) return { ok: false, reason: `These pieces already cost less than ${formatPKR(d.value)} for ${need}.` };
      return { ok: true, itemsMinor: Math.min(saving, coveredMinor), shippingOffMinor: 0 };
    }
    case "FREE_SHIPPING":
      return { ok: true, itemsMinor: 0, shippingOffMinor: Math.max(0, shippingMinor) };
  }
}

export type Applied = { discount: ShopperDiscount; itemsMinor: number; shippingOffMinor: number };

/**
 * The discount the order gets: the biggest saving among those that apply. On a tie the typed code
 * wins (it is what the shopper asked for). `codeProblem` says why a typed code was not used.
 */
export function bestDiscount(discounts: ShopperDiscount[], lines: BagLine[], shippingMinor: number): { applied: Applied | null; codeProblem: string | null; codeOutdone: boolean } {
  let applied: Applied | null = null;
  let codeProblem: string | null = null;
  let codeSaving = -1;
  for (const d of discounts) {
    const p = priceDiscount(d, lines, shippingMinor);
    if (!p.ok) {
      if (d.code) codeProblem = p.reason;
      continue;
    }
    const saving = p.itemsMinor + p.shippingOffMinor;
    if (d.code) codeSaving = saving;
    const best = applied ? applied.itemsMinor + applied.shippingOffMinor : -1;
    if (saving > best || (saving === best && d.code && !applied?.discount.code)) applied = { discount: d, itemsMinor: p.itemsMinor, shippingOffMinor: p.shippingOffMinor };
  }
  const codeOutdone = codeSaving >= 0 && applied !== null && applied.discount.code === null;
  // A code that applies but saves nothing (free delivery on an order that already delivers free).
  if (applied && applied.itemsMinor + applied.shippingOffMinor === 0) applied = null;
  return { applied, codeProblem, codeOutdone };
}

/** Subtotal, discount, delivery and total for a bag, the way checkout and the server both work it out. */
export function discountedTotals(lines: BagLine[], shippingMinor: number, discounts: ShopperDiscount[]) {
  const subtotalMinor = lines.reduce((s, l) => s + l.priceMinor * l.quantity, 0);
  const { applied, codeProblem, codeOutdone } = bestDiscount(discounts, lines, shippingMinor);
  const discountMinor = applied?.itemsMinor ?? 0;
  const deliveryMinor = shippingMinor - (applied?.shippingOffMinor ?? 0);
  return { subtotalMinor, discountMinor, shippingMinor: deliveryMinor, totalMinor: subtotalMinor - discountMinor + deliveryMinor, applied, codeProblem, codeOutdone };
}

// ─── Whether a discount may be used now ──────────────────────────────────────

export type Availability = {
  isActive: boolean;
  archivedAt: Date | null;
  startsAt: Date | null;
  endsAt: Date | null;
  usageLimit: number | null;
  firstOrderOnly: boolean;
  oncePerCustomer: boolean;
};

const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Karachi" });

/**
 * Why a discount cannot be used now, or null. `used` counts orders (cancelled aside); `customer` is
 * known only once the shopper has given a valid mobile number, and is checked again when the order
 * is placed.
 */
export function unavailableReason(
  d: Availability,
  now: Date,
  used: number,
  customer?: { hasOrdered: boolean; usedThis: boolean },
): string | null {
  if (!d.isActive || d.archivedAt) return "This code is no longer active.";
  if (d.startsAt && d.startsAt > now) return `This code starts on ${day.format(d.startsAt)}.`;
  if (d.endsAt && d.endsAt <= now) return "This code has ended.";
  if (d.usageLimit != null && used >= d.usageLimit) return "This code has been used up.";
  if (customer && d.firstOrderOnly && customer.hasOrdered) return "This code is for a first order only.";
  if (customer && d.oncePerCustomer && customer.usedThis) return "This code has already been used with this mobile number.";
  return null;
}

/** How a discount stands, for the dashboard. */
export type DiscountStatus = "Active" | "Scheduled" | "Ended" | "Paused" | "Used up" | "Archived";
export function statusOf(d: Availability, now: Date, used: number): DiscountStatus {
  if (d.archivedAt) return "Archived";
  if (!d.isActive) return "Paused";
  if (d.endsAt && d.endsAt <= now) return "Ended";
  if (d.usageLimit != null && used >= d.usageLimit) return "Used up";
  if (d.startsAt && d.startsAt > now) return "Scheduled";
  return "Active";
}

/** "15% off", "Rs 500 off", "Free delivery", "Any 3 for Rs 5,000". */
export function offerText(d: Pick<DiscountRule, "kind" | "value" | "minQuantity"> & { maxDiscountMinor?: number | null }) {
  const cap = d.maxDiscountMinor != null ? `, up to ${formatPKR(d.maxDiscountMinor)}` : "";
  switch (d.kind) {
    case "PERCENT":
      return `${percentText(d.value)} off${cap}`;
    case "FIXED_AMOUNT":
      return `${formatPKR(d.value)} off`;
    case "BUNDLE":
      // 0: saved as a percentage before set prices were rupees; staff must type the price again.
      return d.value > 0 ? `Any ${d.minQuantity ?? 2} for ${formatPKR(d.value)}` : `Any ${d.minQuantity ?? 2}, price needed`;
    case "FREE_SHIPPING":
      return "Free delivery";
  }
}

// ─── The dashboard's form ────────────────────────────────────────────────────

const text = (max: number) =>
  z
    .string()
    .max(max, `Keep this under ${max} characters.`)
    .refine((s) => !HIDDEN_CHARACTERS.test(s), "This has hidden characters in it. Type it again.");

export const discountInputSchema = z
  .object({
    name: text(DISCOUNT_LIMITS.name).min(1, "Give it a name, like Eid sale or Welcome code."),
    /** Null for an automatic sale. */
    code: z
      .string()
      .refine(isCode, "Use 3 to 20 letters, numbers or dashes, like EID25.")
      .nullable(),
    kind: z.enum(DISCOUNT_KINDS),
    value: z.number().int().min(0),
    line: z.enum(["SILVER", "FASHION"]).nullable(),
    collectionId: z.string().regex(/^[a-z0-9]{1,40}$/i).nullable(),
    minSubtotalMinor: z.number().int().min(1, "Leave it empty for no minimum.").max(DISCOUNT_LIMITS.maxMinSubtotalMinor, "This looks too large.").nullable(),
    maxDiscountMinor: z.number().int().min(1_00, "Enter an amount from Rs 1, or leave it empty for no cap.").max(DISCOUNT_LIMITS.maxFixedMinor, "This looks too large.").nullable(),
    minQuantity: z.number().int().min(2, "A set needs at least 2 pieces.").max(DISCOUNT_LIMITS.maxQuantity, `At most ${DISCOUNT_LIMITS.maxQuantity} pieces.`).nullable(),
    firstOrderOnly: z.boolean(),
    oncePerCustomer: z.boolean(),
    startsAt: z.date().nullable(),
    endsAt: z.date().nullable(),
    usageLimit: z.number().int().min(1, "Leave it empty for no limit.").max(DISCOUNT_LIMITS.maxUsage, "This looks too large.").nullable(),
    isActive: z.boolean(),
  })
  .strict()
  .superRefine((d, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (d.kind === "PERCENT" && (d.value < 1 || d.value > DISCOUNT_LIMITS.maxPercentBps)) issue("value", `Enter a percentage from 0.01 to ${percentText(DISCOUNT_LIMITS.maxPercentBps)}.`);
    if (d.kind === "FIXED_AMOUNT" && (d.value < 1_00 || d.value > DISCOUNT_LIMITS.maxFixedMinor)) issue("value", "Enter an amount from Rs 1.");
    if (d.kind === "BUNDLE" && (d.value < 1_00 || d.value > DISCOUNT_LIMITS.maxFixedMinor)) issue("value", "Enter the price of the whole set, from Rs 1.");
    if (d.kind === "FREE_SHIPPING" && d.value !== 0) issue("value", "Free delivery has no amount.");
    // A set price already fixes what the set costs, so only a percentage needs a cap.
    if (d.kind !== "PERCENT" && d.maxDiscountMinor != null) issue("maxDiscountMinor", "Only a percentage off can have a cap.");
    if (d.kind === "BUNDLE" && d.minQuantity == null) issue("minQuantity", "How many pieces make the set?");
    if (d.kind !== "BUNDLE" && d.minQuantity != null) issue("minQuantity", "Only set prices count pieces.");
    if (d.line && d.collectionId) issue("collectionId", "Choose a line or a collection, not both.");
    if (d.kind === "FREE_SHIPPING" && (d.line || d.collectionId)) issue("collectionId", "Free delivery covers the whole order: choose all pieces.");
    if (d.startsAt && d.endsAt && d.endsAt <= d.startsAt) issue("endsAt", "The end must be after the start.");
    // An automatic sale reaches everyone: limits per customer need a typed code to make sense.
    if (!d.code && (d.firstOrderOnly || d.oncePerCustomer)) issue(d.firstOrderOnly ? "firstOrderOnly" : "oncePerCustomer", "Give it a code: an automatic sale cannot be limited per customer.");
    if (!d.code && d.usageLimit != null) issue("usageLimit", "Give it a code: an automatic sale cannot be limited to a number of orders.");
  });

export type DiscountInput = z.infer<typeof discountInputSchema>;
