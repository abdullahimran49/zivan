import { statusLabels, type OrderStatus } from "@/lib/admin/order-flow";

/** Order status as a small label. Closed orders read quieter; returns are marked in the alert colour. */
export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const style =
    status === "RETURNED_TO_ORIGIN"
      ? "border-alert text-alert"
      : status === "CANCELLED" || status === "CASH_RECEIVED"
        ? "border-line text-stone"
        : "border-ink text-ink";
  return <span className={`label whitespace-nowrap border px-2 py-1 text-[10px] ${style}`}>{statusLabels[status]}</span>;
}
