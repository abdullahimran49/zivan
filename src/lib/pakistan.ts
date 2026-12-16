import { CITY_ALIASES, PK_CITIES } from "./pakistan-cities";

/**
 * Pakistani phone numbers and cities for checkout. Pure functions, shared by the form and the server.
 */

/**
 * Normalises a Pakistani mobile number to E.164 (+923XXXXXXXXX), or returns null.
 * Accepts 03001234567, 3001234567, 923001234567, +92 300 1234567, 0092-300-1234567, and the common
 * +92 0300 1234567 (trunk zero kept after the country code). Urdu/Arabic-Indic digits are read too.
 */
export function normalisePkMobile(input: string): string | null {
  // Extended Arabic-Indic (Urdu, U+06F0-06F9) and Arabic-Indic (U+0660-0669) digits to 0-9.
  const western = input.replace(/[۰-۹٠-٩]/g, (d) => String(((d.charCodeAt(0) - 0x0660) % 0x90) % 10));
  if (/[^\d\s\-().+]/.test(western)) return null;
  const digits = western.replace(/[\s\-().]/g, "").replace(/^\+/, "").replace(/^00/, "");
  let local = digits.startsWith("92") && digits.length >= 12 ? digits.slice(2) : digits;
  if (local.startsWith("0")) local = local.slice(1);
  return /^3\d{9}$/.test(local) ? `+92${local}` : null;
}

/** +923001234567 -> "0300 1234567", how shoppers write it. */
export function formatPkMobile(e164: string) {
  const local = e164.replace(/^\+92/, "0");
  return `${local.slice(0, 4)} ${local.slice(4)}`;
}

/** Cities offered as suggestions (src/lib/pakistan-cities.ts); any other city or town can still be typed. */
export const cities = PK_CITIES;

/** How a typed place is compared: lower case, dots and hyphens dropped, single spaces. */
const placeKey = (input: string) => input.toLowerCase().replace(/[.\u2019']/g, "").replace(/[-_,]/g, " ").replace(/\s+/g, " ").trim();

const byKey = new Map(PK_CITIES.map((c) => [placeKey(c), c]));
// A Map, so a typed word like "constructor" is never read off the object's prototype.
const aliases = new Map(Object.entries(CITY_ALIASES));

/**
 * Tidies a typed city name: trims, collapses spaces, and matches a known city's spelling regardless
 * of case, dots or hyphens, including common short forms ("Pindi", "D.G. Khan", "ISB").
 */
export function normaliseCity(input: string) {
  const tidy = input.trim().replace(/\s+/g, " ");
  const key = placeKey(tidy);
  return byKey.get(key) ?? aliases.get(key) ?? tidy;
}

const listed = new Set<string>(PK_CITIES);

/** Whether a typed city is one of the listed cities (any case, dots, short forms). */
export const isListedCity = (input: string) => listed.has(normaliseCity(input));

/** The message for a city that is not on the list. */
export const CITY_NOT_LISTED = "Choose your city from the list. If your town is not there, pick the nearest city.";

/**
 * Cities for the list under a city box, best first: with nothing typed, every city (big cities
 * first, then A–Z); otherwise a short form's city, names that start with the text, names with a
 * word that starts with it, then names that contain it.
 */
export function matchCities(query: string): readonly string[] {
  const q = placeKey(query);
  if (!q) return PK_CITIES;
  const tiers: string[][] = [[], [], [], []];
  const alias = aliases.get(q);
  if (alias) tiers[0].push(alias);
  for (const city of PK_CITIES) {
    if (city === alias) continue;
    const key = placeKey(city);
    if (key.startsWith(q)) tiers[1].push(city);
    else if (key.split(" ").some((word) => word.startsWith(q))) tiers[2].push(city);
    else if (key.includes(q)) tiers[3].push(city);
  }
  return tiers.flat();
}

/** "ZV-10042", how order numbers are shown to shoppers and staff. */
export const orderCode = (number: number) => `ZV-${number}`;
