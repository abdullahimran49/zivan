"use server";

import { redirect } from "next/navigation";
import { parseRupees } from "@/lib/admin/product-input";
import { PayoutError, previewPayout, recordPayout, type PayoutInput } from "@/lib/admin/payouts";
import type { Reconciled } from "@/lib/admin/payout-rules";
import { requireStaff } from "@/lib/staff/session";

export type PayoutFormState = {
  problems?: string[];
  /** The matched report, shown for a last look before saving. */
  preview?: Pick<Reconciled, "totals" | "differenceMinor"> & { lines: { tracking: string; order: number; kind: "delivered" | "returned"; cashMinor: number; feeMinor: number; taxMinor: number }[] };
};

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");

function read(form: FormData): PayoutInput {
  const amount = parseRupees(str(form.get("amount")));
  return {
    courier: str(form.get("courier")),
    reference: str(form.get("reference")).slice(0, 80),
    receivedOn: str(form.get("receivedOn")),
    amountMinor: amount === null ? Number.NaN : amount,
    report: str(form.get("report")).slice(0, 60_000),
    note: str(form.get("note")).slice(0, 400),
  };
}

/** "Check" reads and matches the report; "Save" records it once the check is clean. */
export async function payoutAction(_prev: PayoutFormState, form: FormData): Promise<PayoutFormState> {
  const staff = await requireStaff("orders.manage");
  const input = read(form);
  if (form.get("intent") === "save") {
    let id: string;
    try {
      id = await recordPayout(staff, input);
    } catch (error) {
      if (error instanceof PayoutError) return { problems: [error.message] };
      throw error;
    }
    redirect(`/admin/payouts/${id}?saved=1`);
  }
  const { problems, result } = await previewPayout(staff, input);
  if (!result) return { problems };
  return {
    problems,
    preview: {
      totals: result.totals,
      differenceMinor: result.differenceMinor,
      lines: result.matched.map((m) => ({ tracking: m.tracking, order: m.parcel.orderNumber, kind: m.kind, cashMinor: m.cashMinor, feeMinor: m.feeMinor, taxMinor: m.taxMinor })),
    },
  };
}
