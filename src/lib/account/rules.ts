/**
 * Shopper account rules (plan v2: sign-in by WhatsApp code or email link; orders and tracking;
 * addresses; wishlist). Pure, so forms, the server and the tests agree. WhatsApp codes wait for the
 * Cloud API (client question O2); email sign-in works now.
 */
import { CITY_NOT_LISTED, isListedCity, normaliseCity, normalisePkMobile } from "@/lib/pakistan";

export const ACCOUNT_RULES = {
  /** How long an emailed link and code work. */
  signInMinutes: 15,
  /** Wrong codes allowed on one email before it must be sent again. */
  codeAttempts: 5,
  /** Sign-in emails one address may be sent in an hour (stops filling someone's inbox). */
  emailsPerHour: 5,
  /** A session lasts this long since it was last used. */
  sessionDays: 30,
  /** Sliding the expiry writes to the database at most this often. */
  refreshHours: 24,
  maxAddresses: 10,
} as const;

/** "Ayesha@Example.com " -> "ayesha@example.com"; null when it is not a plausible address. */
export function normaliseEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  if (email.length > 254 || email.length < 6) return null;
  // One @, a dot in the domain, no spaces, quotes or angle brackets (it goes into an email header).
  if (!/^[a-z0-9._%+'-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,24}$/.test(email)) return null;
  if (email.includes("..")) return null;
  return email;
}

/** The 6-digit code as typed ("123 456", "123-456"), or null. */
export function normaliseCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.replace(/[\s-]/g, "");
  return /^\d{6}$/.test(code) ? code : null;
}

/**
 * Where to go after signing in: only a path on this shop, never another site ("//evil.com",
 * "/\\evil.com", "https://..."). Anything else goes to the account page.
 */
export function safeNext(raw: unknown): string {
  if (typeof raw !== "string" || raw.length > 200) return "/account";
  if (!/^\/(?![/\\])[\w\-./?=&%]*$/.test(raw) || raw.includes("..")) return "/account";
  return raw;
}

/** "ayesha.khan@gmail.com" -> "ay•••@gmail.com", for "we sent a code to ..." without echoing it in full. */
export function maskEmail(email: string) {
  const [local, domain] = email.split("@");
  return `${local.slice(0, Math.min(2, local.length))}•••@${domain}`;
}

export type AddressInput = { name: string; phone: string; line1: string; area: string | null; city: string };
export type AddressErrors = Partial<Record<keyof AddressInput, string>>;

const tidy = (v: unknown, max: number) => (typeof v === "string" ? v.normalize("NFC").replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");

/** A saved address, checked like checkout's delivery fields. */
export function parseAddress(raw: Record<string, unknown>): { ok: true; address: AddressInput } | { ok: false; errors: AddressErrors } {
  const name = tidy(raw.name, 80);
  const phone = normalisePkMobile(tidy(raw.phone, 30));
  const line1 = tidy(raw.line1, 160);
  const area = tidy(raw.area, 80);
  const city = normaliseCity(tidy(raw.city, 60));
  const errors: AddressErrors = {};
  if (name.length < 2) errors.name = "Enter the name for delivery.";
  if (!phone) errors.phone = "Enter a Pakistani mobile number, like 0300 1234567.";
  if (line1.length < 5) errors.line1 = "Enter your house number and street.";
  if (city.length < 2) errors.city = "Enter your city or town.";
  else if (!isListedCity(city)) errors.city = CITY_NOT_LISTED;
  if (Object.keys(errors).length > 0 || !phone) return { ok: false, errors };
  return { ok: true, address: { name, phone, line1, area: area || null, city } };
}

/** The account's own name, optional. */
export function parseName(raw: unknown): { ok: true; name: string | null } | { ok: false; error: string } {
  const name = tidy(raw, 80);
  if (name && name.length < 2) return { ok: false, error: "Enter your name, or leave it empty." };
  if (/[<>]/.test(name)) return { ok: false, error: "Use letters only in your name." };
  return { ok: true, name: name || null };
}

/** Order statuses as shoppers see them (staff steps folded together). */
export const shopperOrderStatus: Record<string, string> = {
  NEW: "Placed",
  CONFIRMED: "Confirmed",
  PACKED: "Being packed",
  BOOKED: "On its way",
  IN_TRANSIT: "On its way",
  DELIVERED: "Delivered",
  CASH_RECEIVED: "Delivered",
  CANCELLED: "Cancelled",
  RETURNED_TO_ORIGIN: "Returned to us",
};
