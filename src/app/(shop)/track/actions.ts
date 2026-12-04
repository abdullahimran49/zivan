"use server";

import { redirect } from "next/navigation";
import { createLimiter } from "@/lib/analytics/limiter";
import { clientKey } from "@/lib/client-key";
import { db } from "@/lib/db";
import { orderToken } from "@/lib/orders";
import { normalisePkMobile } from "@/lib/pakistan";
import { parseOrderNumber, TRACK_LIMITS, TRACK_NOT_FOUND } from "@/lib/track";

export type TrackState = { error?: string; number?: string; phone?: string };

const perClient = createLimiter(TRACK_LIMITS.perClient);
const perOrder = createLimiter(TRACK_LIMITS.perOrder);

/** Finds an order by number and the mobile it was placed with, then opens its signed page. */
export async function trackOrderAction(_prev: TrackState, form: FormData): Promise<TrackState> {
  const rawNumber = String(form.get("number") ?? "").slice(0, 30);
  const rawPhone = String(form.get("phone") ?? "").slice(0, 30);
  const back = { number: rawNumber, phone: rawPhone };
  if (String(form.get("website") ?? "")) return { ...back, error: TRACK_NOT_FOUND };

  const number = parseOrderNumber(rawNumber);
  const phone = normalisePkMobile(rawPhone);
  if (!number) return { ...back, error: "Enter your order number, for example ZV-10042." };
  if (!phone) return { ...back, error: "Enter the mobile number you ordered with, for example 0300 1234567." };

  const client = (await clientKey()) ?? "anonymous";
  if (!perClient.take(client) || !perOrder.take(String(number))) return { ...back, error: "Too many tries. Please wait 15 minutes, or message us on WhatsApp." };

  const order = await db.order.findUnique({ where: { number }, select: { id: true, shipPhone: true } });
  if (!order || order.shipPhone !== phone) return { ...back, error: TRACK_NOT_FOUND };
  redirect(`/order/${encodeURIComponent(orderToken(order.id))}`);
}
