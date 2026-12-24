import { DISCOUNT_KINDS, discountInputSchema, normaliseCode, type DiscountInput, type DiscountKind } from "@/lib/discounts";
import { parseRupees } from "./product-input";

/**
 * Reading the discount form. Pure, so it is unit-tested; the data layer adds what needs the database
 * (code taken, collection exists, stale edits). Percentages are typed as "15" or "12.5" and stored
 * as basis points; amounts in rupees, stored in paisa; dates and times are Pakistan time.
 */

export type DiscountFields = Partial<Record<keyof DiscountInput | "form", string>>;

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");

/** "15" -> 1500, "12.5" -> 1250, "" -> null, anything else -> NaN. */
export function parsePercent(input: string): number | null {
  const s = input.trim().replace(/\s*%$/, "");
  if (s === "") return null;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s)) return Number.NaN;
  const [whole, frac = ""] = s.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

/** A whole number of pieces or uses, or null when blank, NaN when unreadable. */
export function parseCount(input: string): number | null {
  const s = input.trim().replace(/,/g, "");
  if (s === "") return null;
  return /^\d{1,7}$/.test(s) ? Number(s) : Number.NaN;
}

/** Pakistan has no daylight saving: always UTC+5. */
const PK_OFFSET_MS = 5 * 60 * 60 * 1000;

/** "2026-12-20T09:00" typed in Pakistan time -> that moment. Blank -> null; unreadable -> "bad". */
export function parsePkDateTime(input: string): Date | null | "bad" {
  const s = input.trim();
  if (s === "") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(s);
  if (!m) return "bad";
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const utc = Date.UTC(y, mo - 1, d, h, mi);
  const back = new Date(utc);
  // Reject dates that roll over (31 February) and times past 23:59.
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d || h > 23 || mi > 59) return "bad";
  if (y < 2020 || y > 2100) return "bad";
  return new Date(utc - PK_OFFSET_MS);
}

/** A moment as the form's datetime-local value, in Pakistan time. */
export function toPkDateTime(date: Date | null): string {
  if (!date) return "";
  return new Date(date.getTime() + PK_OFFSET_MS).toISOString().slice(0, 16);
}

/** What the form shows for a stored value: "15" for 1500 bps, "500" for Rs 500. */
export function valueText(kind: DiscountKind, value: number): string {
  if (kind === "FREE_SHIPPING") return "";
  if (kind === "BUNDLE" && value === 0) return ""; // an old percentage set: its price must be typed again
  const whole = Math.floor(value / 100);
  const frac = value % 100;
  return frac === 0 ? String(whole) : `${whole}.${String(frac).padStart(2, "0").replace(/0$/, "")}`;
}

/** The form as typed, or the problems with it, field by field. */
export function readDiscountForm(form: FormData): { input: DiscountInput } | { fields: DiscountFields } {
  const fields: DiscountFields = {};
  const kindRaw = str(form.get("kind"));
  const kind = (DISCOUNT_KINDS as readonly string[]).includes(kindRaw) ? (kindRaw as DiscountKind) : null;
  if (!kind) return { fields: { kind: "Choose what the discount gives." } };

  const automatic = str(form.get("trigger")) === "automatic";
  const codeText = normaliseCode(str(form.get("code")).slice(0, 40));
  if (!automatic && !codeText) fields.code = "Type the code shoppers will enter, like EID25.";

  let value = 0;
  const valueRaw = str(form.get("value"));
  if (kind === "PERCENT") {
    const v = parsePercent(valueRaw);
    if (v === null || Number.isNaN(v)) fields.value = "Type a percentage, like 15 or 12.5.";
    else value = v;
  } else if (kind === "FIXED_AMOUNT" || kind === "BUNDLE") {
    const v = parseRupees(valueRaw);
    if (v === null || Number.isNaN(v)) fields.value = kind === "BUNDLE" ? "Type the set's price in rupees, like 5000." : "Type an amount in rupees, like 500.";
    else value = v;
  }

  const minSub = parseRupees(str(form.get("minSubtotal")));
  if (Number.isNaN(minSub)) fields.minSubtotalMinor = "Type an amount in rupees, like 5000.";
  const maxOff = kind === "PERCENT" ? parseRupees(str(form.get("maxDiscount"))) : null;
  if (Number.isNaN(maxOff)) fields.maxDiscountMinor = "Type an amount in rupees, like 5000.";
  const minQty = kind === "BUNDLE" ? parseCount(str(form.get("minQuantity"))) : null;
  if (Number.isNaN(minQty)) fields.minQuantity = "Type a number of pieces, like 3.";
  const limit = automatic ? null : parseCount(str(form.get("usageLimit")));
  if (Number.isNaN(limit)) fields.usageLimit = "Type a number of orders, like 100.";
  const startsAt = parsePkDateTime(str(form.get("startsAt")));
  if (startsAt === "bad") fields.startsAt = "Choose a date and time.";
  const endsAt = parsePkDateTime(str(form.get("endsAt")));
  if (endsAt === "bad") fields.endsAt = "Choose a date and time.";

  const scope = str(form.get("scope"));
  const line = scope === "line:SILVER" ? "SILVER" : scope === "line:FASHION" ? "FASHION" : null;
  const collectionId = scope.startsWith("collection:") ? scope.slice("collection:".length) : null;
  if (scope && !line && !collectionId && scope !== "all") fields.collectionId = "Choose which pieces it covers.";

  if (Object.keys(fields).length > 0) return { fields };

  const parsed = discountInputSchema.safeParse({
    name: str(form.get("name")).trim().replace(/\s+/g, " "),
    code: automatic ? null : codeText,
    kind,
    value,
    line,
    collectionId,
    minSubtotalMinor: minSub,
    maxDiscountMinor: maxOff,
    minQuantity: minQty,
    firstOrderOnly: !automatic && form.get("firstOrderOnly") === "on",
    oncePerCustomer: !automatic && form.get("oncePerCustomer") === "on",
    startsAt,
    endsAt,
    usageLimit: limit,
    isActive: form.get("isActive") === "on",
  });
  if (parsed.success) return { input: parsed.data };
  for (const issue of parsed.error.issues) {
    const key = (issue.path[0] as keyof DiscountInput | undefined) ?? "form";
    fields[key] ??= issue.message;
  }
  return { fields };
}
