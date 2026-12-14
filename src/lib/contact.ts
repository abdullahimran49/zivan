import { formatPkMobile } from "./pakistan";
import type { ShopInfo } from "./store-settings";

/**
 * The shop's public contact details, from the shop info saved at /admin/settings (or, until then,
 * CONTACT_WHATSAPP and CONTACT_EMAIL; see `parseShop`). Anything not set is null, and pages fall
 * back to Track order.
 */
export function contactFrom(shop: ShopInfo) {
  return {
    whatsapp: shop.whatsapp ? { e164: shop.whatsapp, display: formatPkMobile(shop.whatsapp) } : null,
    email: shop.email || null,
    instagram: shop.instagram ? { handle: shop.instagram, url: `https://www.instagram.com/${encodeURIComponent(shop.instagram)}/` } : null,
    hours: shop.hours || null,
  };
}

/** A wa.me chat link with an optional first message. */
export function whatsappLink(e164: string, text?: string) {
  const url = new URL(`https://wa.me/${e164.replace(/\D/g, "")}`);
  if (text) url.searchParams.set("text", text.slice(0, 1000));
  return url.toString();
}

/** WhatsApp chats about one piece, its name and address typed in: to order it, and to ask for it back. */
export function pieceWhatsapp(e164: string, name: string, url: string) {
  return {
    order: whatsappLink(e164, `Hello ZIVAN, I would like to order ${name}: ${url}`),
    notify: whatsappLink(e164, `Hello ZIVAN, please tell me when ${name} is back: ${url}`),
  };
}
