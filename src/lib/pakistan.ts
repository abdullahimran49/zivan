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

/** Cities offered as suggestions; any other city or town can still be typed. */
export const cities = [
  "Karachi", "Lahore", "Islamabad", "Rawalpindi", "Faisalabad", "Multan", "Peshawar", "Quetta", "Hyderabad", "Gujranwala",
  "Sialkot", "Sargodha", "Bahawalpur", "Sukkur", "Larkana", "Abbottabad", "Mardan", "Sahiwal", "Gujrat", "Sheikhupura",
  "Rahim Yar Khan", "Jhang", "Dera Ghazi Khan", "Kasur", "Okara", "Mirpur Khas", "Nawabshah", "Chiniot", "Kamoke",
  "Hafizabad", "Sadiqabad", "Burewala", "Khanewal", "Muzaffargarh", "Mandi Bahauddin", "Jhelum", "Wah Cantonment",
  "Taxila", "Attock", "Chakwal", "Mansehra", "Swat", "Mingora", "Kohat", "Bannu", "Dera Ismail Khan", "Muzaffarabad",
  "Mirpur", "Gilgit", "Skardu", "Gwadar", "Turbat", "Vehari", "Pakpattan", "Toba Tek Singh", "Narowal", "Daska",
] as const;

/** Tidies a typed city name: trims, collapses spaces, and matches a known city's spelling regardless of case. */
export function normaliseCity(input: string) {
  const tidy = input.trim().replace(/\s+/g, " ");
  return cities.find((c) => c.toLowerCase() === tidy.toLowerCase()) ?? tidy;
}

/** "ZV-10042", how order numbers are shown to shoppers and staff. */
export const orderCode = (number: number) => `ZV-${number}`;
