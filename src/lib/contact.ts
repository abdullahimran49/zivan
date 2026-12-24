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

/** A piece's own page: /<line>/<category>/<piece>. */
export const isPiecePath = (pathname: string) => /^\/(silver|fashion)\/[^/]+\/[^/]+\/?$/.test(pathname);

/**
 * The first message typed into a WhatsApp chat opened from a page: about the piece on its own page
 * (with its address, so staff see which one), about sizes on the size guide, about an order on the
 * delivery and returns pages. Addresses only of public product pages, never of anything private.
 */
export function chatOpening(pathname: string, site: string) {
  if (isPiecePath(pathname)) return `Hello ZIVAN, I have a question about this piece: ${site}${pathname}`;
  if (pathname === "/size-guide") return "Hello ZIVAN, please help me find my size.";
  if (["/track", "/returns", "/shipping"].includes(pathname)) return "Hello ZIVAN, I have a question about my order.";
  return "Hello ZIVAN, I have a question.";
}
