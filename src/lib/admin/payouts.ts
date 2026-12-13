import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/staff/audit";
import { can } from "@/lib/staff/roles";
import type { Staff } from "@/lib/staff/session";
import { courierOptions } from "./order-flow";
import { PAYOUT_LIMITS, readReport, reconcile, type BookedParcel, type Reconciled } from "./payout-rules";

/**
 * Recording courier payouts (COD reconciliation). A preview matches the pasted report and changes
 * nothing; saving does the same check again inside one transaction with the orders locked, then
 * moves delivered orders to Cash received and stores each parcel's fee and withheld tax. A report
 * is recorded once per courier and reference.
 */

type Tx = Prisma.TransactionClient;
const TX = { maxWait: 10_000, timeout: 30_000 };

export class PayoutError extends Error {}

export type PayoutInput = { courier: string; reference: string; receivedOn: string; amountMinor: number; report: string; note?: string };

/** The parcels a report names, as the database has them now. */
async function parcelsFor(tx: Tx | typeof db, courier: string, trackings: string[]): Promise<BookedParcel[]> {
  if (trackings.length === 0) return [];
  const rows = await tx.shipment.findMany({
    where: { courier, trackingNumber: { in: trackings, mode: "insensitive" } },
    select: { id: true, trackingNumber: true, codAmountMinor: true, returnedAt: true, payoutId: true, order: { select: { id: true, number: true, status: true, totalMinor: true, advanceMinor: true } } },
  });
  return rows.map((s) => ({
    shipmentId: s.id,
    orderId: s.order.id,
    orderNumber: s.order.number,
    courier,
    tracking: s.trackingNumber ?? "",
    orderStatus: s.order.status,
    codAmountMinor: s.codAmountMinor ?? s.order.totalMinor - s.order.advanceMinor,
    returned: s.returnedAt !== null,
    paidOut: s.payoutId !== null,
  }));
}

/** Checks the form's own fields. Returns the problems, or none. */
function checkInput(input: PayoutInput): string[] {
  const out: string[] = [];
  if (!courierOptions.some((c) => c.value === input.courier && c.value !== "other")) out.push("Choose the courier.");
  if (!/^[\w ./#-]{2,60}$/.test(input.reference.trim())) out.push(`Enter the payout's reference from the courier, like CPR-48213 (up to ${PAYOUT_LIMITS.reference} letters and numbers).`);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(input.receivedOn) ? new Date(`${input.receivedOn}T12:00:00+05:00`) : null;
  if (!day || Number.isNaN(day.getTime()) || day.getTime() > Date.now() + 86_400_000) out.push("Enter the day the money reached the bank.");
  if (!Number.isInteger(input.amountMinor) || input.amountMinor < 0) out.push("Enter the amount received, in rupees.");
  if ((input.note ?? "").length > PAYOUT_LIMITS.note) out.push(`Keep the note under ${PAYOUT_LIMITS.note} characters.`);
  return out;
}

export type PayoutCheck = { problems: string[]; result: Reconciled | null };

/** Reads and matches a report without saving anything. */
export async function previewPayout(staff: Staff, input: PayoutInput): Promise<PayoutCheck> {
  if (!can(staff.role, "orders.manage")) throw new PayoutError("Your role cannot record payouts.");
  const problems = checkInput(input);
  const { lines, errors } = readReport(input.report);
  if (problems.length || errors.length) return { problems: [...problems, ...errors], result: null };
  const result = reconcile(input.courier, lines, await parcelsFor(db, input.courier, lines.map((l) => l.tracking)), input.amountMinor);
  return { problems: result.problems, result };
}

/** Saves a payout whose report matches in full and adds up to the money received. Returns its id. */
export async function recordPayout(staff: Staff, input: PayoutInput) {
  if (!can(staff.role, "orders.manage")) throw new PayoutError("Your role cannot record payouts.");
  const problems = checkInput(input);
  const { lines, errors } = readReport(input.report);
  if (problems.length || errors.length) throw new PayoutError([...problems, ...errors][0]);
  const reference = input.reference.trim();

  try {
    return await db.$transaction(async (tx) => {
      // Lock the orders first (in id order, so two payouts at once cannot deadlock), then match again.
      const found = await parcelsFor(tx, input.courier, lines.map((l) => l.tracking));
      const ids = [...new Set(found.map((p) => p.orderId))].sort();
      if (ids.length) await tx.$queryRaw`SELECT id FROM "Order" WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
      const check = reconcile(input.courier, lines, await parcelsFor(tx, input.courier, lines.map((l) => l.tracking)), input.amountMinor);
      if (check.problems.length) throw new PayoutError(check.problems[0]);
      if (check.differenceMinor !== 0) throw new PayoutError("The report does not add up to the money received. Check the amount and the lines, then try again.");

      const receivedAt = new Date(`${input.receivedOn}T12:00:00+05:00`);
      const payout = await tx.courierPayout.create({
        data: {
          courier: input.courier,
          reference,
          receivedAt,
          amountMinor: input.amountMinor,
          cashMinor: check.totals.cashMinor,
          feesMinor: check.totals.feesMinor,
          taxMinor: check.totals.taxMinor,
          note: input.note?.trim() || null,
          staffId: staff.id,
        },
      });
      for (const m of check.matched) {
        await tx.shipment.update({
          where: { id: m.parcel.shipmentId },
          data: { payoutId: payout.id, feeMinor: m.feeMinor, withheldTaxMinor: m.taxMinor, ...(m.kind === "delivered" ? { remittedAt: receivedAt, remittanceRef: reference } : {}) },
        });
        if (m.kind === "delivered") {
          await tx.order.update({ where: { id: m.parcel.orderId }, data: { status: "CASH_RECEIVED" } });
          await tx.payment.updateMany({ where: { orderId: m.parcel.orderId, method: "COD", status: "PENDING" }, data: { status: "PAID", reference } });
          await tx.orderStatusChange.create({ data: { orderId: m.parcel.orderId, from: "DELIVERED", to: "CASH_RECEIVED", actor: staff.id, note: `Courier payout ${reference}` } });
        }
      }
      await audit(tx, {
        staffId: staff.id,
        action: "payout.record",
        entity: "CourierPayout",
        entityId: payout.id,
        after: { courier: input.courier, reference, amountMinor: input.amountMinor, parcels: check.matched.length, ...check.totals },
      });
      return payout.id;
    }, TX);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new PayoutError(`A payout with the reference ${reference} from this courier is already recorded.`);
    throw error;
  }
}

// ─── Reading ─────────────────────────────────────────────────────────────────

/** Payouts, newest first, with the cash still owed by couriers (delivered, not paid out). */
export async function payoutsOverview() {
  const [payouts, [pending]] = await Promise.all([
    db.courierPayout.findMany({ orderBy: [{ receivedAt: "desc" }, { createdAt: "desc" }], take: 100, include: { _count: { select: { shipments: true } } } }),
    db.$queryRaw<{ orders: number; amount: bigint }[]>`
      SELECT count(*)::int AS orders, COALESCE(sum(o."totalMinor" - o."advanceMinor"), 0)::bigint AS amount FROM "Order" o WHERE o.status = 'DELIVERED'`,
  ]);
  return { payouts, pending: { orders: pending.orders, amountMinor: Number(pending.amount) } };
}

export async function getPayout(id: string) {
  return db.courierPayout.findUnique({
    where: { id },
    include: {
      staff: { select: { name: true } },
      shipments: { orderBy: { trackingNumber: "asc" }, select: { trackingNumber: true, codAmountMinor: true, feeMinor: true, withheldTaxMinor: true, returnedAt: true, order: { select: { id: true, number: true } } } },
    },
  });
}
