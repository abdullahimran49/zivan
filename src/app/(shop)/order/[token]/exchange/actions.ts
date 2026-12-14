"use server";

import { redirect } from "next/navigation";
import { clientKey } from "@/lib/client-key";
import { requestExchange } from "@/lib/exchanges/exchanges";
import type { RequestErrors } from "@/lib/exchanges/rules";
import { verifyOrderToken } from "@/lib/orders";
import { takeLimits } from "@/lib/rate-limit";

export type ExchangeFormState = { error?: string; errors?: RequestErrors; values?: Record<string, string> };

// A handful of tries an hour is plenty for a real customer; it stops scripted floods.
const PER_CLIENT = { limit: 10, windowMs: 60 * 60_000 };
const PER_ORDER = { limit: 10, windowMs: 60 * 60_000 };

/** A customer's exchange or refund request, from the signed order link. */
export async function requestExchangeAction(token: string, _prev: ExchangeFormState, form: FormData): Promise<ExchangeFormState> {
  const orderId = verifyOrderToken(String(token));
  if (!orderId) return { error: "This link is not valid. Open your order again from Track order." };

  const values: Record<string, string> = {};
  const quantities: Record<string, number> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value !== "string") continue;
    if (key.startsWith("qty:") && Object.keys(quantities).length < 50) {
      const id = key.slice(4, 64);
      quantities[id] = /^\d{1,2}$/.test(value) ? Number(value) : -1;
      values[key] = value;
    } else if (["reasonCode", "reason", "kind", "wanted"].includes(key)) {
      values[key] = value.slice(0, 600);
    }
  }
  // Bots fill every field; people never see this one.
  if (String(form.get("website") ?? "")) return { error: "Something went wrong. Please try again.", values };

  const client = (await clientKey()) ?? "anonymous";
  if (!(await takeLimits(["exchange:client", client, PER_CLIENT], ["exchange:order", orderId, PER_ORDER]))) return { error: "Too many tries. Please wait a while, or message us on WhatsApp.", values };

  const result = await requestExchange(orderId, { quantities, reasonCode: values.reasonCode, reason: values.reason, isRefund: values.kind, wanted: values.wanted }, { kind: "customer" });
  if (!result.ok) return { error: result.message ?? "Please check the highlighted answers.", errors: result.errors, values };
  redirect(`/order/${encodeURIComponent(token)}?requested=1#exchanges`);
}
