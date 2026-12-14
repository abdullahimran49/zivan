import type { z } from "zod";
import { parseRupees } from "@/lib/admin/product-input";
import { normaliseCity, normalisePkMobile } from "@/lib/pakistan";
import {
  codSchema,
  DELIVERY_LIMITS,
  deliverySchema,
  shopSchema,
  TEMPLATE_KEYS,
  templatesSchema,
  type CodRules,
  type DeliverySettings,
  type ShopInfo,
  type Templates,
} from "@/lib/store-settings";

/**
 * Reading the settings forms. Pure, so it is unit-tested; the data layer adds the version check.
 * Every reader returns the cleaned value, or the problems with it, keyed by the form field's name.
 *
 * Delivery field names: standardFee, standardDaysMin, standardDaysMax, freeOver, holdMinutes, and
 * for each zone row i (0 to zoneCount-1): zone{i}Id, zone{i}Name, zone{i}Cities (one per line or
 * comma-separated), zone{i}Fee, zone{i}DaysMin, zone{i}DaysMax.
 */

export type SettingFields = Record<string, string>;
type Read<T> = { input: T } | { fields: SettingFields };

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");
/** One line of text: runs of spaces and line breaks become one space. */
const line = (form: FormData, name: string) => str(form.get(name)).replace(/\s+/g, " ").trim();
/** Text that keeps its line breaks (an address), with spaces tidied on each line and blank lines dropped. */
const lines = (form: FormData, name: string) =>
  str(form.get(name))
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
const whole = (v: string) => (/^\d{1,3}$/.test(v) ? Number(v) : Number.NaN);
/** Rupees typed as "250", "Rs 250" or "1,500.50", in paisa; NaN when blank or unreadable. */
const rupees = (v: string) => parseRupees(v) ?? Number.NaN;

/** First message per field: zod paths become form field names through `name`. */
function fieldsFrom(error: z.ZodError, name: (path: PropertyKey[]) => string): SettingFields {
  const out: SettingFields = {};
  for (const issue of error.issues) {
    const key = name(issue.path);
    out[key] ??= issue.code === "invalid_type" ? "Enter a number." : issue.message;
  }
  return out;
}

// ─── Shop info ───────────────────────────────────────────────────────────────

export function readShopForm(form: FormData): Read<ShopInfo> {
  const typedPhone = line(form, "whatsapp");
  const phone = typedPhone ? normalisePkMobile(typedPhone) : "";
  const candidate = {
    // A number typed in any usual way is stored as +923001234567; anything else is refused below.
    whatsapp: phone ?? typedPhone,
    email: line(form, "email").toLowerCase(),
    instagram: line(form, "instagram").replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/\/+$/, ""),
    returnAddress: lines(form, "returnAddress"),
    hours: line(form, "hours"),
  };
  const parsed = shopSchema.safeParse(candidate);
  return parsed.success ? { input: parsed.data } : { fields: fieldsFrom(parsed.error, (p) => String(p[0] ?? "form")) };
}

// ─── Delivery ────────────────────────────────────────────────────────────────

/** Cities in a zone box: one per line or comma-separated, tidied to the known spelling, repeats dropped. */
export function citiesFrom(text: string) {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of text.split(/[\n,;]+/)) {
    const city = normaliseCity(raw);
    if (!city || seen.has(city.toLowerCase())) continue;
    seen.add(city.toLowerCase());
    out.push(city);
  }
  return out;
}

export function readDeliveryForm(form: FormData): Read<DeliverySettings> {
  const count = Number(line(form, "zoneCount"));
  if (!Number.isInteger(count) || count < 0 || count > DELIVERY_LIMITS.zones) {
    return { fields: { zones: `At most ${DELIVERY_LIMITS.zones} zones.` } };
  }
  const zones = Array.from({ length: count }, (_, i) => ({
    id: line(form, `zone${i}Id`),
    name: line(form, `zone${i}Name`),
    cities: citiesFrom(str(form.get(`zone${i}Cities`))),
    feeMinor: rupees(line(form, `zone${i}Fee`)),
    days: { min: whole(line(form, `zone${i}DaysMin`)), max: whole(line(form, `zone${i}DaysMax`)) },
  }));
  const candidate = {
    standardFeeMinor: rupees(line(form, "standardFee")),
    standardDays: { min: whole(line(form, "standardDaysMin")), max: whole(line(form, "standardDaysMax")) },
    freeOverMinor: rupees(line(form, "freeOver")),
    zones,
    holdMinutes: whole(line(form, "holdMinutes")),
  };
  const parsed = deliverySchema.safeParse(candidate);
  if (parsed.success) return { input: parsed.data };

  const top: Record<string, string> = { standardFeeMinor: "standardFee", freeOverMinor: "freeOver", holdMinutes: "holdMinutes" };
  const zoneField: Record<string, string> = { id: "Name", name: "Name", cities: "Cities", feeMinor: "Fee" };
  return {
    fields: fieldsFrom(parsed.error, (p) => {
      const [first, second, third, fourth] = p.map(String);
      if (first === "standardDays") return second === "min" ? "standardDaysMin" : "standardDaysMax";
      if (first === "zones" && second !== undefined && /^\d+$/.test(second)) {
        if (third === "days") return `zone${second}${fourth === "min" ? "DaysMin" : "DaysMax"}`;
        return `zone${second}${zoneField[third ?? ""] ?? "Name"}`;
      }
      if (first === "zones") return "zones";
      return top[first ?? ""] ?? "form";
    }),
  };
}

// ─── WhatsApp templates ──────────────────────────────────────────────────────

export function readTemplatesForm(form: FormData): Read<Templates> {
  const candidate = Object.fromEntries(
    TEMPLATE_KEYS.map((k) => [
      k,
      // Keep paragraph breaks (WhatsApp shows them), tidy everything else.
      str(form.get(k))
        .split(/\r?\n/)
        .map((l) => l.replace(/[^\S\n]+/g, " ").trim())
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim(),
    ]),
  );
  const parsed = templatesSchema.safeParse(candidate);
  return parsed.success ? { input: parsed.data } : { fields: fieldsFrom(parsed.error, (p) => String(p[0] ?? "form")) };
}

// ─── Cash on delivery rules ──────────────────────────────────────────────────

/** Field names: advanceFee, advanceFromScore, advanceSilverFrom, maxCodOrder, advanceInstructions. Blank rupee boxes mean 0 (off). */
export function readCodForm(form: FormData): Read<CodRules> {
  const money = (name: string) => (line(form, name) === "" ? 0 : rupees(line(form, name)));
  const candidate = {
    advanceFeeMinor: money("advanceFee"),
    advanceFromScore: Number(line(form, "advanceFromScore")),
    advanceSilverFromMinor: money("advanceSilverFrom"),
    maxCodOrderMinor: money("maxCodOrder"),
    advanceInstructions: lines(form, "advanceInstructions"),
  };
  const parsed = codSchema.safeParse(candidate);
  if (parsed.success) return { input: parsed.data };
  const names: Record<string, string> = {
    advanceFeeMinor: "advanceFee",
    advanceFromScore: "advanceFromScore",
    advanceSilverFromMinor: "advanceSilverFrom",
    maxCodOrderMinor: "maxCodOrder",
    advanceInstructions: "advanceInstructions",
  };
  return { fields: fieldsFrom(parsed.error, (p) => names[String(p[0])] ?? "form") };
}
