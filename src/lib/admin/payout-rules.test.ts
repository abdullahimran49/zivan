import { describe, expect, it } from "vitest";
import { readReport, reconcile, type BookedParcel } from "./payout-rules";

describe("readReport", () => {
  it("reads lines pasted from a spreadsheet, skipping the headings", () => {
    const { lines, errors } = readReport("Tracking\tCOD\tFee\tTax\npx-1001\t2,100\t180\t42\nPX1002\t4950\t180\n");
    expect(errors).toEqual([]);
    expect(lines).toEqual([
      { line: 2, tracking: "PX-1001", cashMinor: 2_100_00, feeMinor: 180_00, taxMinor: 42_00 },
      { line: 3, tracking: "PX1002", cashMinor: 4_950_00, feeMinor: 180_00, taxMinor: 0 },
    ]);
  });

  it("reads typed lines with commas or semicolons, and rupees written with Rs or paisa", () => {
    const { lines, errors } = readReport("PX2001, 2100, 180.50, 0\nPX2002; Rs 1850; 180; -\n\n");
    expect(errors).toEqual([]);
    expect(lines.map((l) => [l.tracking, l.cashMinor, l.feeMinor, l.taxMinor])).toEqual([
      ["PX2001", 2_100_00, 180_50, 0],
      ["PX2002", 1_850_00, 180_00, 0],
    ]);
  });

  it("names the line of anything it cannot read", () => {
    const { lines, errors } = readReport("PX3001, 2,100, 180, 42\nnot a number!\t100\nPX3003\tlots\nPX3004\n");
    expect(lines).toEqual([]);
    expect(errors).toEqual([
      "Line 1: more than four columns. Leave out thousand separators, or paste from the spreadsheet.",
      'Line 2: "not a number!" is not a tracking number.',
      "Line 3: the cash for PX3003 is not an amount in rupees.",
      "Line 4: the cash for PX3004 is not an amount in rupees.",
    ]);
  });

  it("asks for a report when there is nothing to read", () => {
    expect(readReport(" \n ").errors).toEqual(["Paste the courier's report: one parcel per line."]);
  });
});

describe("reconcile", () => {
  const parcel = (over: Partial<BookedParcel>): BookedParcel => ({
    shipmentId: "s1",
    orderId: "o1",
    orderNumber: 10001,
    courier: "postex",
    tracking: "PX1",
    orderStatus: "DELIVERED",
    codAmountMinor: 2_100_00,
    returned: false,
    paidOut: false,
    ...over,
  });
  const parcels = [
    parcel({}),
    parcel({ shipmentId: "s2", orderId: "o2", orderNumber: 10002, tracking: "PX2", orderStatus: "RETURNED_TO_ORIGIN", returned: true }),
    parcel({ shipmentId: "s3", orderId: "o3", orderNumber: 10003, tracking: "PX3", orderStatus: "IN_TRANSIT" }),
    parcel({ shipmentId: "s4", orderId: "o4", orderNumber: 10004, tracking: "PX4", orderStatus: "CASH_RECEIVED", paidOut: true }),
    parcel({ shipmentId: "s5", orderId: "o5", orderNumber: 10005, tracking: "LP5", courier: "leopards" }),
  ];
  const line = (n: number, tracking: string, cashMinor: number, feeMinor = 0, taxMinor = 0) => ({ line: n, tracking, cashMinor, feeMinor, taxMinor });

  it("settles a delivered parcel and a return's fee, and checks the money adds up", () => {
    const r = reconcile("postex", [line(1, "PX1", 2_100_00, 180_00, 42_00), line(2, "PX2", 0, 180_00)], parcels, 1_698_00);
    expect(r.problems).toEqual([]);
    expect(r.matched.map((m) => [m.parcel.orderId, m.kind])).toEqual([["o1", "delivered"], ["o2", "returned"]]);
    expect(r.totals).toEqual({ cashMinor: 2_100_00, feesMinor: 360_00, taxMinor: 42_00, netMinor: 1_698_00 });
    expect(r.differenceMinor).toBe(0);
  });

  it("reports the difference when the money received does not match", () => {
    expect(reconcile("postex", [line(1, "PX1", 2_100_00, 180_00)], parcels, 1_900_00).differenceMinor).toBe(-20_00);
  });

  it("refuses unknown, repeated, unfinished and already settled parcels, and other couriers' parcels", () => {
    const r = reconcile("postex", [line(1, "PX9", 100_00), line(2, "PX1", 2_100_00), line(3, "PX1", 2_100_00), line(4, "PX3", 2_100_00), line(5, "PX4", 2_100_00), line(6, "LP5", 2_100_00)], parcels, 0);
    expect(r.matched.map((m) => m.tracking)).toEqual(["PX1"]);
    expect(r.problems).toEqual([
      "Line 1 (PX9): no parcel booked with this courier has this tracking number.",
      "Line 3 (PX1): listed twice.",
      "Line 4 (PX3): order ZV-10003 is not marked delivered yet. Mark it delivered first.",
      "Line 5 (PX4): order ZV-10004 was settled in an earlier payout.",
      "Line 6 (LP5): no parcel booked with this courier has this tracking number.",
    ]);
  });

  it("refuses cash that is not what the rider was to collect, and cash on a return", () => {
    const r = reconcile("postex", [line(1, "PX1", 2_000_00), line(2, "PX2", 500_00)], parcels, 0);
    expect(r.matched).toEqual([]);
    expect(r.problems).toEqual([
      "Line 1 (PX1): the rider was to collect Rs 2,100 for order ZV-10001, but the report says Rs 2,000.",
      "Line 2 (PX2): order ZV-10002 came back, so no cash was collected, but the report says Rs 500.",
    ]);
  });
});
