import { parseRupees } from "./product-input";

/**
 * COD reconciliation (plan v2, "Orders, COD and couriers"): a courier pays out the cash it collected,
 * less its fees and the tax it withheld, with a payment report listing the parcels. Staff paste that
 * report; these rules read it and match every line to a parcel the shop booked. Pure, so the
 * preview, the save and the tests share them; payouts.ts adds the database.
 */

export const PAYOUT_LIMITS = { lines: 500, reference: 60, note: 300 } as const;

export type ReportLine = { line: number; tracking: string; cashMinor: number; feeMinor: number; taxMinor: number };
export type ReadReport = { lines: ReportLine[]; errors: string[] };

const normalTracking = (s: string) => s.trim().toUpperCase();

/**
 * One parcel per line: tracking number, cash collected, courier fee, tax withheld (fee and tax may be
 * left out, meaning 0). Columns are separated by tabs (pasted from a spreadsheet), semicolons or
 * commas; with commas, amounts must not use thousand separators. A first line of headings is skipped.
 */
export function readReport(text: string): ReadReport {
  const lines: ReportLine[] = [];
  const errors: string[] = [];
  const raw = text.split(/\r?\n/);
  const first = raw.findIndex((row) => row.trim() !== "");
  raw.forEach((row, i) => {
    const n = i + 1;
    if (!row.trim()) return;
    const sep = row.includes("\t") ? "\t" : row.includes(";") ? ";" : ",";
    const cells = row.split(sep).map((c) => c.trim());
    while (cells.length > 1 && cells[cells.length - 1] === "") cells.pop();
    const [tracking = "", cash = "", fee = "", tax = ""] = cells;
    // A first row of headings ("Tracking, COD, Fee, Tax"): no figure in the cash column.
    if (i === first && !/\d/.test(cash)) return;
    if (cells.length > 4) {
      errors.push(`Line ${n}: more than four columns. ${sep === "," ? "Leave out thousand separators, or paste from the spreadsheet." : "Keep tracking number, cash, fee and tax."}`);
      return;
    }
    if (!/^[A-Za-z0-9-]{4,40}$/.test(tracking)) {
      errors.push(`Line ${n}: "${tracking.slice(0, 40)}" is not a tracking number.`);
      return;
    }
    const money = (v: string, what: string) => {
      if (v === "") return what === "cash" ? Number.NaN : 0;
      const p = parseRupees(v.replace(/^-$/, "0"));
      return p === null ? 0 : p;
    };
    const cashMinor = money(cash, "cash");
    const feeMinor = money(fee, "fee");
    const taxMinor = money(tax, "tax");
    const bad = [Number.isNaN(cashMinor) && "cash", Number.isNaN(feeMinor) && "fee", Number.isNaN(taxMinor) && "tax"].filter(Boolean);
    if (bad.length) {
      errors.push(`Line ${n}: the ${bad.join(" and ")} for ${normalTracking(tracking)} is not an amount in rupees.`);
      return;
    }
    lines.push({ line: n, tracking: normalTracking(tracking), cashMinor, feeMinor, taxMinor });
  });
  if (lines.length > PAYOUT_LIMITS.lines) errors.push(`At most ${PAYOUT_LIMITS.lines} parcels in one payout: split the report.`);
  if (lines.length === 0 && errors.length === 0) errors.push("Paste the courier's report: one parcel per line.");
  return { lines, errors };
}

/** A parcel the shop booked, as the database has it. */
export type BookedParcel = {
  shipmentId: string;
  orderId: string;
  orderNumber: number;
  courier: string;
  tracking: string;
  orderStatus: string;
  /** The cash the rider was to collect (order total less any advance). */
  codAmountMinor: number;
  returned: boolean;
  paidOut: boolean;
};

export type MatchedLine = ReportLine & { parcel: BookedParcel; kind: "delivered" | "returned" };

export type Reconciled = {
  matched: MatchedLine[];
  problems: string[];
  totals: { cashMinor: number; feesMinor: number; taxMinor: number; netMinor: number };
  /** amount received − (cash − fees − tax): must be 0 to save. */
  differenceMinor: number;
};

const rs = (minor: number) => `Rs ${(minor / 100).toLocaleString("en-PK", { maximumFractionDigits: 2 })}`;

/**
 * Matches each report line to a parcel this courier carried, and checks it can be settled: delivered
 * and not paid out yet with exactly the cash it was to collect, or returned (no cash, fee only).
 * Then checks the report adds up to the money received.
 */
export function reconcile(courier: string, lines: ReportLine[], parcels: BookedParcel[], amountMinor: number): Reconciled {
  const problems: string[] = [];
  const matched: MatchedLine[] = [];
  const byTracking = new Map(parcels.filter((p) => p.courier === courier).map((p) => [normalTracking(p.tracking), p]));
  const seen = new Set<string>();
  for (const l of lines) {
    const at = `Line ${l.line} (${l.tracking})`;
    if (seen.has(l.tracking)) {
      problems.push(`${at}: listed twice.`);
      continue;
    }
    seen.add(l.tracking);
    const parcel = byTracking.get(l.tracking);
    if (!parcel) {
      problems.push(`${at}: no parcel booked with this courier has this tracking number.`);
      continue;
    }
    const order = `ZV-${parcel.orderNumber}`;
    if (parcel.paidOut) {
      problems.push(`${at}: order ${order} was settled in an earlier payout.`);
      continue;
    }
    if (parcel.returned || parcel.orderStatus === "RETURNED_TO_ORIGIN") {
      if (l.cashMinor !== 0) problems.push(`${at}: order ${order} came back, so no cash was collected, but the report says ${rs(l.cashMinor)}.`);
      else matched.push({ ...l, parcel, kind: "returned" });
      continue;
    }
    if (parcel.orderStatus !== "DELIVERED") {
      problems.push(`${at}: order ${order} is not marked delivered yet. Mark it delivered first.`);
      continue;
    }
    if (l.cashMinor !== parcel.codAmountMinor) {
      problems.push(`${at}: the rider was to collect ${rs(parcel.codAmountMinor)} for order ${order}, but the report says ${rs(l.cashMinor)}.`);
      continue;
    }
    matched.push({ ...l, parcel, kind: "delivered" });
  }
  const sum = (k: "cashMinor" | "feeMinor" | "taxMinor") => matched.reduce((t, m) => t + m[k], 0);
  const totals = { cashMinor: sum("cashMinor"), feesMinor: sum("feeMinor"), taxMinor: sum("taxMinor"), netMinor: 0 };
  totals.netMinor = totals.cashMinor - totals.feesMinor - totals.taxMinor;
  return { matched, problems, totals, differenceMinor: amountMinor - totals.netMinor };
}
