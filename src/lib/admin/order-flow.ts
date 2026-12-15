import { can, type Permission, type Role } from "../staff/roles";

/**
 * The order workflow from plan v2: New → Confirmed → Packed → Booked → In transit → Delivered →
 * Cash received, with Cancelled and Returned to origin as side paths. Pure, so the same rules drive
 * the buttons staff see, the server actions and the tests.
 */

export const orderStatuses = ["NEW", "CONFIRMED", "PACKED", "BOOKED", "IN_TRANSIT", "DELIVERED", "CASH_RECEIVED", "CANCELLED", "RETURNED_TO_ORIGIN"] as const;
export type OrderStatus = (typeof orderStatuses)[number];

export const statusLabels: Record<OrderStatus, string> = {
  NEW: "To confirm",
  CONFIRMED: "Confirmed",
  PACKED: "Packed",
  BOOKED: "Booked",
  IN_TRANSIT: "In transit",
  DELIVERED: "Delivered",
  CASH_RECEIVED: "Cash received",
  CANCELLED: "Cancelled",
  RETURNED_TO_ORIGIN: "Returned",
};

export type OrderAction = "confirm" | "cancel" | "pack" | "book" | "ship" | "deliver" | "return" | "cash";

type Step = { from: readonly OrderStatus[]; to: OrderStatus; permission: Permission; label: string };

export const steps: Record<OrderAction, Step> = {
  confirm: { from: ["NEW"], to: "CONFIRMED", permission: "orders.manage", label: "Confirmed with the customer" },
  pack: { from: ["CONFIRMED"], to: "PACKED", permission: "orders.pack", label: "Mark packed" },
  book: { from: ["PACKED"], to: "BOOKED", permission: "orders.pack", label: "Booked with the courier" },
  ship: { from: ["BOOKED"], to: "IN_TRANSIT", permission: "orders.manage", label: "Picked up by the courier" },
  deliver: { from: ["BOOKED", "IN_TRANSIT"], to: "DELIVERED", permission: "orders.manage", label: "Mark delivered" },
  cash: { from: ["DELIVERED"], to: "CASH_RECEIVED", permission: "orders.manage", label: "Cash received from the courier" },
  // A booked parcel has not left the shop yet, so it can still be cancelled.
  cancel: { from: ["NEW", "CONFIRMED", "PACKED", "BOOKED"], to: "CANCELLED", permission: "orders.manage", label: "Cancel order" },
  return: { from: ["BOOKED", "IN_TRANSIT"], to: "RETURNED_TO_ORIGIN", permission: "orders.manage", label: "Came back (returned)" },
};

export const isOrderAction = (v: unknown): v is OrderAction => typeof v === "string" && v in steps;

/** What this role may do to an order in this status, in workflow order. */
export function actionsFor(status: OrderStatus, role: Role): OrderAction[] {
  return (Object.keys(steps) as OrderAction[]).filter((a) => steps[a].from.includes(status) && can(role, steps[a].permission));
}

/** Pieces go back on the shelf when an order is cancelled or comes back. */
export const returnsStock = (to: OrderStatus) => to === "CANCELLED" || to === "RETURNED_TO_ORIGIN";

/** Plan v2 and client questions O3/O4. */
export const ORDER_RULES = {
  /** An order not confirmed this long after it was placed shows as overdue. */
  confirmOverdueHours: 24,
  /** Unconfirmed orders are cancelled after this long, but only once staff have tried to call (O3). */
  autoCancelHours: 48,
  /** Refused parcels before cash on delivery is switched off for a number (O4). */
  refusalsToBlock: 2,
  /** A confirmed order not booked with the courier after this long needs attention. */
  notShippedHours: 48,
  /** A parcel still with the courier this long after booking is stuck: chase the courier. */
  stuckWithCourierDays: 5,
} as const;

/** Order queues on the orders page, each a group of statuses. */
export const queues = {
  confirm: { label: "To confirm", statuses: ["NEW"] },
  pack: { label: "To pack", statuses: ["CONFIRMED"] },
  book: { label: "To book", statuses: ["PACKED"] },
  transit: { label: "On the way", statuses: ["BOOKED", "IN_TRANSIT"] },
  cash: { label: "Cash due", statuses: ["DELIVERED"] },
  done: { label: "Done", statuses: ["CASH_RECEIVED"] },
  closed: { label: "Cancelled or returned", statuses: ["CANCELLED", "RETURNED_TO_ORIGIN"] },
} as const satisfies Record<string, { label: string; statuses: readonly OrderStatus[] }>;

export type Queue = keyof typeof queues;
export const isQueue = (v: unknown): v is Queue => typeof v === "string" && v in queues;

/** Packers work the packing and booking queues only. */
export function queuesFor(role: Role): Queue[] {
  if (can(role, "orders.manage")) return Object.keys(queues) as Queue[];
  return can(role, "orders.pack") ? ["pack", "book"] : [];
}

/** The queue an order in this status sits in. */
export const queueOf = (status: OrderStatus) => (Object.keys(queues) as Queue[]).find((q) => (queues[q].statuses as readonly OrderStatus[]).includes(status))!;

/** May this role open an order in this status? Packers only see orders in their queues. */
export const canOpen = (role: Role, status: OrderStatus) => queuesFor(role).includes(queueOf(status));

export const cancelReasons = ["Customer cancelled", "Could not reach the customer", "Fake or duplicate order", "Out of stock", "Other"] as const;
export const courierOptions = [
  { value: "postex", label: "PostEx" },
  { value: "leopards", label: "Leopards" },
  { value: "tcs", label: "TCS" },
  { value: "trax", label: "Trax" },
  { value: "mnp", label: "M&P" },
  { value: "other", label: "Other" },
] as const;
export const courierLabel = (value: string) => courierOptions.find((c) => c.value === value)?.label ?? value;

/** Validates what each step needs from staff. Returns an error message, or null when it is fine. */
export function checkStepInput(action: OrderAction, input: { reason?: string; trackingNumber?: string; courier?: string; reference?: string }) {
  if (action === "cancel" && !input.reason?.trim()) return "Choose why the order is cancelled.";
  if (action === "return" && !input.reason?.trim()) return "Say why the parcel came back.";
  if (action === "book") {
    if (!courierOptions.some((c) => c.value === input.courier)) return "Choose the courier.";
    const tracking = input.trackingNumber?.trim() ?? "";
    if (!/^[A-Za-z0-9-]{4,40}$/.test(tracking)) return "Enter the tracking number from the courier's booking (letters, numbers and dashes).";
  }
  if (action === "cash" && (input.reference?.length ?? 0) > 80) return "Keep the payment reference under 80 characters.";
  return null;
}

/** Hours since a date, for "placed 5 hours ago" and overdue checks. */
export const hoursSince = (date: Date, now = new Date()) => (now.getTime() - date.getTime()) / 3_600_000;

export function ageLabel(date: Date, now = new Date()) {
  const minutes = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} days ago`;
}
