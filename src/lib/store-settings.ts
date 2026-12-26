import { z } from "zod";
import { formatPKR } from "./money";
import { cities, normaliseCity, normalisePkMobile } from "./pakistan";
import { HIDDEN_CHARACTERS } from "./text-rules";

/**
 * The shop's settings (plan v2, "Settings": shop info, delivery zones and fees, WhatsApp templates).
 * Pure, so checkout, the shop, the dashboard and the tests share one set of rules. Stored values are
 * always read back through the `parse…` functions, which fall back to the defaults for anything
 * missing or malformed, so a bad row can never break checkout.
 *
 * Courier accounts wait on the courier decision (C5/C6); staff and roles live at /admin/staff.
 */

const clean = (max: number) =>
  z
    .string()
    .max(max, `Keep this under ${max} characters.`)
    .refine((s) => !HIDDEN_CHARACTERS.test(s.replace(/\n/g, "")), "This has hidden characters in it. Type it again.");

// ─── Delivery ────────────────────────────────────────────────────────────────

export const DELIVERY_LIMITS = {
  zones: 12,
  citiesPerZone: 80,
  zoneName: 40,
  city: 40,
  /** Rs 5,000 delivery is surely a typo for Rs 500. */
  maxFeeMinor: 5_000_00,
  maxFreeOverMinor: 10_000_000_00,
  maxDays: 30,
  minHold: 5,
  maxHold: 60,
} as const;

const fee = z
  .number()
  .int("Whole rupees and paisa only.")
  .min(0, "A fee cannot be below zero.")
  .max(DELIVERY_LIMITS.maxFeeMinor, `A delivery fee over ${formatPKR(DELIVERY_LIMITS.maxFeeMinor)} looks wrong.`);

const days = z
  .object({ min: z.number().int().min(1).max(DELIVERY_LIMITS.maxDays), max: z.number().int().min(1).max(DELIVERY_LIMITS.maxDays) })
  .strict()
  .refine((d) => d.min <= d.max, { message: "The first number of days must not be more than the second.", path: ["max"] });

export const zoneSchema = z
  .object({
    /** Stable id, so the editor can move zones without mixing up their errors. */
    id: z.string().regex(/^[a-z0-9]{8}$/, "Refresh the page and try again."),
    name: clean(DELIVERY_LIMITS.zoneName).min(1, "Give the zone a name, like Lahore or Big cities."),
    cities: z
      .array(clean(DELIVERY_LIMITS.city).min(2, "City names need at least two letters."))
      .min(1, "List at least one city.")
      .max(DELIVERY_LIMITS.citiesPerZone, `At most ${DELIVERY_LIMITS.citiesPerZone} cities in one zone.`),
    feeMinor: fee,
    days,
  })
  .strict();

export const deliverySchema = z
  .object({
    /** What delivery costs anywhere not in a zone. */
    standardFeeMinor: fee,
    standardDays: days,
    /** Orders this size or more deliver free, everywhere. 0 makes every order free. */
    freeOverMinor: z.number().int().min(0, "This cannot be below zero.").max(DELIVERY_LIMITS.maxFreeOverMinor, "This looks too large."),
    zones: z.array(zoneSchema).max(DELIVERY_LIMITS.zones, `At most ${DELIVERY_LIMITS.zones} zones.`),
    /** Minutes checkout holds pieces for a shopper. */
    holdMinutes: z
      .number()
      .int()
      .min(DELIVERY_LIMITS.minHold, `Hold pieces for at least ${DELIVERY_LIMITS.minHold} minutes.`)
      .max(DELIVERY_LIMITS.maxHold, `Hold pieces for at most ${DELIVERY_LIMITS.maxHold} minutes.`),
  })
  .strict()
  .superRefine((d, ctx) => {
    // A city in two zones would have two prices: refuse, naming the city and the second zone.
    const seen = new Map<string, string>();
    d.zones.forEach((zone, i) => {
      const own = new Set<string>();
      zone.cities.forEach((c) => {
        const key = cityKey(c);
        if (own.has(key)) return;
        own.add(key);
        const other = seen.get(key);
        if (other !== undefined) ctx.addIssue({ code: "custom", path: ["zones", i, "cities"], message: `${normaliseCity(c)} is already in ${other}.` });
        else seen.set(key, zone.name);
      });
    });
    const names = new Set<string>();
    d.zones.forEach((zone, i) => {
      const key = zone.name.trim().toLowerCase();
      if (names.has(key)) ctx.addIssue({ code: "custom", path: ["zones", i, "name"], message: "Another zone has this name." });
      names.add(key);
    });
  });

export type DeliveryZone = z.infer<typeof zoneSchema>;
export type DeliverySettings = z.infer<typeof deliverySchema>;

/** Plan v2 defaults: Rs 250 anywhere, free from Rs 5,000, 2 to 5 working days, 15-minute holds. */
export const defaultDelivery: DeliverySettings = {
  standardFeeMinor: 250_00,
  standardDays: { min: 2, max: 5 },
  freeOverMinor: 5_000_00,
  zones: [],
  holdMinutes: 15,
};

/** How a city is compared: the known spelling, case and spaces ignored ("lahore ", "LAHORE" and "Lahore" match). */
export const cityKey = (city: string) => normaliseCity(city).toLowerCase();

/** What the shop tells shoppers about delivery: fees and times, without the dashboard-only zone ids and names. */
export type ShopperDelivery = Pick<DeliverySettings, "standardFeeMinor" | "standardDays" | "freeOverMinor"> & {
  zones: Pick<DeliveryZone, "cities" | "feeMinor" | "days">[];
};

export const shopperDelivery = (d: DeliverySettings): ShopperDelivery => ({
  standardFeeMinor: d.standardFeeMinor,
  standardDays: d.standardDays,
  freeOverMinor: d.freeOverMinor,
  zones: d.zones.map((z) => ({ cities: z.cities, feeMinor: z.feeMinor, days: z.days })),
});

type ZoneLike = Pick<DeliveryZone, "cities" | "feeMinor">;

/** The zone a city belongs to, or null for the standard fee. */
export function zoneFor<Z extends ZoneLike>(city: string | null | undefined, delivery: { zones: Z[] }): Z | null {
  if (!city || !city.trim()) return null;
  const key = cityKey(city);
  return delivery.zones.find((z) => z.cities.some((c) => cityKey(c) === key)) ?? null;
}

/**
 * What delivery costs: nothing for an empty bag or at the free-delivery size, otherwise the city's
 * zone fee, or the standard fee for a city in no zone (or before the city is known).
 */
export function deliveryFeeFor(subtotalMinor: number, city: string | null | undefined, delivery: { zones: ZoneLike[]; standardFeeMinor: number; freeOverMinor: number }) {
  if (subtotalMinor <= 0 || subtotalMinor >= delivery.freeOverMinor) return 0;
  return zoneFor(city, delivery)?.feeMinor ?? delivery.standardFeeMinor;
}

/** "2 to 5", or "3" when both ends match. */
export const daysText = (d: { min: number; max: number }) => (d.min === d.max ? String(d.min) : `${d.min} to ${d.max}`);

/** The shortest and longest delivery time across every city, for pages that do not know the shopper's. */
export function daysRange(delivery: { zones: Pick<DeliveryZone, "days">[]; standardDays: { min: number; max: number } }) {
  const all = [delivery.standardDays, ...delivery.zones.map((z) => z.days)];
  return { min: Math.min(...all.map((d) => d.min)), max: Math.max(...all.map((d) => d.max)) };
}

/** A city's delivery fee before any free-delivery size: what a courier pickup for an exchange costs. */
export const cityFee = (city: string | null | undefined, delivery: { zones: ZoneLike[]; standardFeeMinor: number }) => zoneFor(city, delivery)?.feeMinor ?? delivery.standardFeeMinor;

/** Working days for a city: its zone's, or the standard ones. */
export function daysFor(city: string | null | undefined, delivery: { zones: (ZoneLike & Pick<DeliveryZone, "days">)[]; standardDays: { min: number; max: number } }) {
  return zoneFor(city, delivery)?.days ?? delivery.standardDays;
}

/** Whether a city's fee can differ from the standard fee, so the bag says it is worked out at checkout. */
export const feesVary = (delivery: { zones: ZoneLike[]; standardFeeMinor: number }) => delivery.zones.some((z) => z.feeMinor !== delivery.standardFeeMinor);

/** One sentence for the shop's pages: "Rs 150 in Lahore, Rs 200 in Karachi or Islamabad, and Rs 250 everywhere else". */
export function feesSentence(delivery: { zones: ZoneLike[]; standardFeeMinor: number }) {
  const zones = delivery.zones.filter((z) => z.feeMinor !== delivery.standardFeeMinor);
  if (zones.length === 0) return `${formatPKR(delivery.standardFeeMinor)} anywhere in Pakistan`;
  const parts = zones.map((z) => `${formatPKR(z.feeMinor)} in ${list(z.cities.map(normaliseCity), "or")}`);
  return `${parts.join(", ")}, and ${formatPKR(delivery.standardFeeMinor)} everywhere else`;
}

function list(items: string[], word: string) {
  const unique = [...new Set(items)];
  if (unique.length > 4) return `${unique.slice(0, 3).join(", ")} and ${unique.length - 3} more cities`;
  return unique.length <= 1 ? (unique[0] ?? "") : `${unique.slice(0, -1).join(", ")} ${word} ${unique.at(-1)}`;
}

/**
 * Stored delivery settings, read defensively. Older shops stored three separate settings
 * (deliveryFeeMinor, freeShippingThresholdMinor, reservationMinutes); those are read when no
 * `delivery` setting exists yet.
 */
export function parseDelivery(stored: unknown, legacy: Record<string, unknown> = {}): DeliverySettings {
  const parsed = deliverySchema.safeParse(stored);
  if (parsed.success) return parsed.data;
  const money = (v: unknown, max: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max ? (v as number) : null);
  const hold = legacy.reservationMinutes;
  return {
    ...defaultDelivery,
    standardFeeMinor: money(legacy.deliveryFeeMinor, DELIVERY_LIMITS.maxFeeMinor) ?? defaultDelivery.standardFeeMinor,
    freeOverMinor: money(legacy.freeShippingThresholdMinor, DELIVERY_LIMITS.maxFreeOverMinor) ?? defaultDelivery.freeOverMinor,
    holdMinutes:
      Number.isInteger(hold) && (hold as number) >= DELIVERY_LIMITS.minHold && (hold as number) <= DELIVERY_LIMITS.maxHold
        ? (hold as number)
        : defaultDelivery.holdMinutes,
  };
}

/** Cities offered as suggestions when listing a zone's cities. */
export const knownCities = cities;

// ─── Cash on delivery rules ──────────────────────────────────────────────────

/**
 * Plan v2 "Fraud and fake-order controls" and client question O4 (COD rules): an advance delivery
 * fee for high-risk and large Silver orders, paid by bank transfer or wallet before dispatch, and an
 * optional ceiling on cash-on-delivery orders. The numbers are placeholders until the client decides.
 */
export const COD_LIMITS = {
  maxAdvanceMinor: 5_000_00,
  maxOrderMinor: 10_000_000_00,
  instructions: 400,
} as const;

/** The risk thresholds staff pick from; NEVER_SCORE switches the risk rule off. */
export const ADVANCE_SCORE_OPTIONS = [
  { value: 60, label: "High-risk orders" },
  { value: 30, label: "Medium- and high-risk orders" },
  { value: 101, label: "Never, by risk" },
] as const;
export const NEVER_SCORE = 101;

export const codSchema = z
  .object({
    advanceFeeMinor: z
      .number()
      .int("Whole rupees and paisa only.")
      .min(0, "This cannot be below zero.")
      .max(COD_LIMITS.maxAdvanceMinor, `An advance over ${formatPKR(COD_LIMITS.maxAdvanceMinor)} looks wrong.`),
    advanceFromScore: z.number().int().refine((v) => ADVANCE_SCORE_OPTIONS.some((o) => o.value === v), "Choose when to ask for an advance."),
    /** Silver pieces worth this much or more in one order ask for an advance. 0: never. */
    advanceSilverFromMinor: z.number().int().min(0, "This cannot be below zero.").max(COD_LIMITS.maxOrderMinor, "This looks too large."),
    /** Orders above this cannot be paid in cash on delivery. 0: no limit. */
    maxCodOrderMinor: z.number().int().min(0, "This cannot be below zero.").max(COD_LIMITS.maxOrderMinor, "This looks too large."),
    /** How to pay the advance (account title, IBAN, wallet number), shown on the shopper's order page. */
    advanceInstructions: clean(COD_LIMITS.instructions),
  })
  .strict();

export type CodRules = z.infer<typeof codSchema>;

export const defaultCod: CodRules = {
  advanceFeeMinor: 250_00,
  advanceFromScore: 60,
  advanceSilverFromMinor: 25_000_00,
  maxCodOrderMinor: 0,
  advanceInstructions: "",
};

export function parseCod(stored: unknown): CodRules {
  const parsed = codSchema.safeParse(stored);
  return parsed.success ? parsed.data : defaultCod;
}

/** Whether cash on delivery is allowed for an order of this total. */
export const codAllowed = (totalMinor: number, cod: Pick<CodRules, "maxCodOrderMinor">) => cod.maxCodOrderMinor === 0 || totalMinor <= cod.maxCodOrderMinor;

// ─── Shop info ───────────────────────────────────────────────────────────────

export const SHOP_LIMITS = { email: 120, instagram: 30, address: 300, hours: 120 } as const;

export const shopSchema = z
  .object({
    /** E.164 (+923001234567), or empty until the number is ready. */
    whatsapp: z.string().refine((s) => s === "" || normalisePkMobile(s) === s, "Enter a Pakistani mobile number, like 0300 1234567."),
    email: clean(SHOP_LIMITS.email).refine((s) => s === "" || isEmail(s), "Enter an email address, like hello@zivan.pk."),
    /** Handle without the @. */
    instagram: z.string().refine((s) => s === "" || /^(?!.*\.\.)(?!\.)[a-z0-9._]{1,30}(?<!\.)$/i.test(s), "Enter the Instagram name, like zivan.pk."),
    /** Where returned parcels go; printed on packing slips. */
    returnAddress: clean(SHOP_LIMITS.address),
    /** When messages are answered, shown on the contact page. */
    hours: clean(SHOP_LIMITS.hours),
  })
  .strict();

export type ShopInfo = z.infer<typeof shopSchema>;

export const defaultShop: ShopInfo = { whatsapp: "", email: "", instagram: "", returnAddress: "", hours: "" };

export function isEmail(s: string) {
  return /^[^\s@<>"(),;:\\[\]]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,}$/i.test(s) && s.length <= SHOP_LIMITS.email;
}

/**
 * Stored shop info, read defensively. Until it is saved in the dashboard, the WhatsApp number and
 * email come from CONTACT_WHATSAPP and CONTACT_EMAIL (passed in, so this stays pure).
 */
export function parseShop(stored: unknown, env: { whatsapp?: string; email?: string } = {}): ShopInfo {
  const parsed = shopSchema.safeParse(stored);
  if (parsed.success) return parsed.data;
  const email = (env.email ?? "").trim();
  return { ...defaultShop, whatsapp: normalisePkMobile(env.whatsapp ?? "") ?? "", email: isEmail(email) ? email : "" };
}

// ─── WhatsApp templates ──────────────────────────────────────────────────────

/**
 * Messages staff send to a customer with one tap from the order page (the plan's fallback while the
 * WhatsApp Cloud API waits on Meta, O2). Each opens WhatsApp with the words filled in; staff read
 * them before pressing send.
 */
export const TEMPLATE_KEYS = ["confirm", "missedCall", "shipped", "delivered", "returned"] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

export const TEMPLATE_LABELS: Record<TemplateKey, { title: string; when: string }> = {
  confirm: { title: "Confirm the order", when: "A new order, before it is packed." },
  missedCall: { title: "We could not reach you", when: "After a call that was not answered." },
  shipped: { title: "On its way", when: "Once the parcel is booked with the courier." },
  delivered: { title: "Delivered", when: "After delivery: thanks, and how to ask for an exchange." },
  returned: { title: "Parcel came back", when: "When the courier returns the parcel to the shop." },
};

/** Words a template can use; the order page fills them in. */
export const TEMPLATE_FIELDS = {
  name: "The customer's first name",
  order: "The order number, like ZV-10042",
  total: "What the customer pays, like Rs 2,350",
  items: "The pieces, like Zara Hoops × 2",
  city: "The delivery city",
  courier: "The courier, once booked",
  tracking: "The tracking number, once booked",
  order_link: "The customer's private order page",
  exchange_days: "Days after delivery a piece can come back, like 7",
} as const;
export type TemplateField = keyof typeof TEMPLATE_FIELDS;

export const TEMPLATE_MAX = 700;

const templateText = clean(TEMPLATE_MAX)
  .min(1, "Write the message, or put back the suggested words.")
  .refine((s) => [...s.matchAll(/\{([^{}]*)\}/g)].every((m) => Object.hasOwn(TEMPLATE_FIELDS, m[1])), {
    message: `Only these can go in curly brackets: ${Object.keys(TEMPLATE_FIELDS).map((k) => `{${k}}`).join(", ")}.`,
  });

export const templatesSchema = z.object(Object.fromEntries(TEMPLATE_KEYS.map((k) => [k, templateText])) as Record<TemplateKey, typeof templateText>).strict();
export type Templates = Record<TemplateKey, string>;

export const defaultTemplates: Templates = {
  confirm:
    "Assalam o alaikum {name}, thank you for your ZIVAN order {order} ({items}). The total is {total}, paid in cash on delivery to {city}. Please reply YES to confirm, or let us know if anything should change.",
  missedCall:
    "Assalam o alaikum {name}, we tried to call you about your ZIVAN order {order}. Please reply YES to confirm it, or tell us a good time to call.",
  shipped:
    "Good news {name}: your ZIVAN order {order} is on its way with {courier}. Tracking number: {tracking}. Please keep {total} ready for the rider.",
  delivered:
    "Thank you for shopping with ZIVAN, {name}. We hope you love your pieces. If something is not right, you can ask for an exchange within {exchange_days} days from your order page: {order_link}",
  returned:
    "Assalam o alaikum {name}, your ZIVAN order {order} came back to us from the courier. Would you still like it? Reply here and we will send it again.",
};

/** Stored templates, read defensively: each template that is missing or no longer fits the rules uses its suggested words. */
export function parseTemplates(stored: unknown): Templates {
  const out = { ...defaultTemplates };
  if (!stored || typeof stored !== "object") return out;
  for (const key of TEMPLATE_KEYS) {
    const v = templateText.safeParse((stored as Record<string, unknown>)[key]);
    if (v.success) out[key] = v.data;
  }
  return out;
}

/** Fills a template's words. Anything not known yet (no tracking number before booking) reads as a dash. */
export function fillTemplate(text: string, values: Partial<Record<TemplateField, string>>) {
  return text.replace(/\{([a-z_]+)\}/g, (whole, key: string) =>
    Object.hasOwn(TEMPLATE_FIELDS, key) ? (values[key as TemplateField]?.trim() || "–") : whole,
  );
}
