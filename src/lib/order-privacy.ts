import { formatPkMobile } from "./pakistan";

/**
 * What an order link still shows as time passes. The link has no expiry (customers keep it for
 * exchanges and reviews) and may be forwarded, so it shows only what its page still needs. Pure.
 */
export const ORDER_PRIVACY = {
  /** Straight after checkout the whole mobile number shows, so a typing mistake can be seen. */
  fullPhoneMinutes: 30,
  /** The surname and street address go this long after the order is finished. */
  addressDays: 30,
} as const;

const FINISHED = new Set(["DELIVERED", "CASH_RECEIVED", "CANCELLED", "RETURNED_TO_ORIGIN"]);

/** +923001234567 -> "0300 ••••567": enough for its owner to recognise. */
export function maskPkMobile(e164: string) {
  const shown = formatPkMobile(e164);
  return shown.length < 8 ? "your number" : `${shown.slice(0, 5)}••••${shown.slice(-3)}`;
}

export function shownPhone(order: { shipPhone: string; createdAt: Date }, now = new Date()) {
  const fresh = now.getTime() - order.createdAt.getTime() < ORDER_PRIVACY.fullPhoneMinutes * 60_000;
  return fresh ? formatPkMobile(order.shipPhone) : maskPkMobile(order.shipPhone);
}

/** Whether the full name and street address have gone. Orders still under way always show them. */
export function addressHidden(order: { status: string; createdAt: Date; deliveredAt: Date | null | undefined }, now = new Date()) {
  if (!FINISHED.has(order.status)) return false;
  const finished = order.deliveredAt ?? order.createdAt;
  return now.getTime() - finished.getTime() >= ORDER_PRIVACY.addressDays * 86_400_000;
}
