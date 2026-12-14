import { formatPKR } from "@/lib/money";
import { orderCode } from "@/lib/pakistan";
import { fillTemplate, TEMPLATE_KEYS, type TemplateField, type TemplateKey, type Templates } from "@/lib/store-settings";
import type { OrderStatus } from "./order-flow";

/**
 * The one-tap WhatsApp messages on a staff order page (templates at /admin/settings/messages).
 * Pure, so what a customer is sent is unit-tested.
 */

/** Which messages fit an order now, first; the others stay one tap away. */
export function suggestedTemplates(status: OrderStatus): TemplateKey[] {
  switch (status) {
    case "NEW":
      return ["confirm", "missedCall"];
    case "BOOKED":
    case "IN_TRANSIT":
      return ["shipped"];
    case "DELIVERED":
    case "CASH_RECEIVED":
      return ["delivered"];
    case "RETURNED_TO_ORIGIN":
      return ["returned"];
    default:
      return [];
  }
}

type OrderForMessage = {
  number: number;
  shipName: string;
  shipCity: string;
  totalMinor: number;
  advanceMinor: number;
  items: { name: string; variantLabel: string | null; quantity: number }[];
};

/** The words a template can use, for one order. The total is what the rider collects. */
export function templateValues(
  order: OrderForMessage,
  extra: { courier?: string | null; tracking?: string | null; orderLink?: string | null; exchangeDays: number },
): Record<TemplateField, string> {
  return {
    name: order.shipName.trim().split(/\s+/)[0] ?? "",
    order: orderCode(order.number),
    total: formatPKR(order.totalMinor - order.advanceMinor),
    items: order.items.map((i) => `${i.name}${i.variantLabel ? ` (${i.variantLabel})` : ""} × ${i.quantity}`).join(", "),
    city: order.shipCity,
    courier: extra.courier ?? "",
    tracking: extra.tracking ?? "",
    order_link: extra.orderLink ?? "",
    exchange_days: String(extra.exchangeDays),
  };
}

/** Every message for this order, filled in, suggested ones first. */
export function orderMessages(templates: Templates, status: OrderStatus, values: Record<TemplateField, string>) {
  const suggested = suggestedTemplates(status);
  const keys = [...suggested, ...TEMPLATE_KEYS.filter((k) => !suggested.includes(k))];
  return keys.map((key) => ({ key, suggested: suggested.includes(key), text: fillTemplate(templates[key], values) }));
}
