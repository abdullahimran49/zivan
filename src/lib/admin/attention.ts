import "server-only";
import { db } from "@/lib/db";
import { ORDER_RULES } from "./order-flow";

/**
 * Dashboard counts that need more than a status: parcels stuck with the courier and bestsellers
 * that have sold out (plan: "Needs attention"). The rest of the dashboard counts statuses directly.
 */

/** Orders still booked or on the way whose parcel was booked over ORDER_RULES.stuckWithCourierDays ago. */
export function stuckWithCourier(now = new Date()) {
  const before = new Date(now.getTime() - ORDER_RULES.stuckWithCourierDays * 24 * 3_600_000);
  return db.order.count({
    where: {
      status: { in: ["BOOKED", "IN_TRANSIT"] },
      shipments: { some: { OR: [{ bookedAt: { lt: before } }, { bookedAt: null, createdAt: { lt: before } }] } },
    },
  });
}

/** Live pieces in the Bestsellers collection with nothing left to sell. */
export function soldOutBestsellers() {
  return db.product.count({
    where: { status: "LIVE", collections: { some: { collection: { slug: "bestsellers" } } }, variants: { every: { stock: { lte: 0 } } } },
  });
}
