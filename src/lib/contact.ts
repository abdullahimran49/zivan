import { formatPkMobile, normalisePkMobile } from "./pakistan";

/**
 * The shop's public contact details, from the environment so they can be set at launch without a
 * code change (the WhatsApp number waits on O2). Anything unset or malformed is left out.
 */
export function shopContact() {
  const phone = normalisePkMobile(process.env.CONTACT_WHATSAPP ?? "");
  const email = (process.env.CONTACT_EMAIL ?? "").trim();
  return {
    whatsapp: phone ? { e164: phone, display: formatPkMobile(phone) } : null,
    email: /^[^\s@<>"]{1,64}@[a-z0-9.-]{1,190}\.[a-z]{2,}$/i.test(email) ? email : null,
  };
}

/** A wa.me chat link with an optional first message. */
export function whatsappLink(e164: string, text?: string) {
  const url = new URL(`https://wa.me/${e164.replace(/\D/g, "")}`);
  if (text) url.searchParams.set("text", text.slice(0, 500));
  return url.toString();
}
