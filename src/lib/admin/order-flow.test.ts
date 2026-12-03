import { describe, expect, it } from "vitest";
import { actionsFor, ageLabel, canOpen, checkStepInput, orderStatuses, queueOf, queues, queuesFor, returnsStock, steps } from "./order-flow";

describe("order workflow", () => {
  it("follows plan v2: confirm, pack, book, ship, deliver, cash", () => {
    expect(actionsFor("NEW", "OWNER")).toEqual(["confirm", "cancel"]);
    expect(actionsFor("CONFIRMED", "OWNER")).toEqual(["pack", "cancel"]);
    expect(actionsFor("PACKED", "OWNER")).toEqual(["book", "cancel"]);
    expect(actionsFor("BOOKED", "OWNER")).toEqual(["ship", "deliver", "cancel", "return"]);
    expect(actionsFor("IN_TRANSIT", "OWNER")).toEqual(["deliver", "return"]);
    expect(actionsFor("DELIVERED", "OWNER")).toEqual(["cash"]);
  });

  it("ends at cash received, cancelled or returned", () => {
    for (const s of ["CASH_RECEIVED", "CANCELLED", "RETURNED_TO_ORIGIN"] as const) expect(actionsFor(s, "OWNER")).toEqual([]);
  });

  it("puts stock back only when an order is cancelled or comes back", () => {
    expect(orderStatuses.filter(returnsStock)).toEqual(["CANCELLED", "RETURNED_TO_ORIGIN"]);
  });

  it("lets packers pack and book, and nothing else", () => {
    expect(actionsFor("NEW", "PACKER")).toEqual([]);
    expect(actionsFor("CONFIRMED", "PACKER")).toEqual(["pack"]);
    expect(actionsFor("PACKED", "PACKER")).toEqual(["book"]);
    expect(actionsFor("BOOKED", "PACKER")).toEqual([]);
    expect(queuesFor("PACKER")).toEqual(["pack", "book"]);
    expect(canOpen("PACKER", "CONFIRMED")).toBe(true);
    expect(canOpen("PACKER", "NEW")).toBe(false);
    expect(queuesFor("UPLOADER")).toEqual([]);
    expect(actionsFor("CONFIRMED", "UPLOADER")).toEqual([]);
  });

  it("puts every status in exactly one queue", () => {
    for (const s of orderStatuses) {
      expect(Object.values(queues).filter((q) => (q.statuses as readonly string[]).includes(s))).toHaveLength(1);
      expect(queueOf(s)).toBeDefined();
    }
  });

  it("never moves an order to the status it is already in", () => {
    for (const step of Object.values(steps)) expect(step.from).not.toContain(step.to);
  });
});

describe("step input", () => {
  it("needs a reason to cancel or return", () => {
    expect(checkStepInput("cancel", {})).toMatch(/why/);
    expect(checkStepInput("cancel", { reason: "  " })).toMatch(/why/);
    expect(checkStepInput("cancel", { reason: "Customer cancelled" })).toBeNull();
    expect(checkStepInput("return", {})).toMatch(/why/);
  });

  it("needs a known courier and a plain tracking number to book", () => {
    expect(checkStepInput("book", { courier: "postex", trackingNumber: "CX-12345678" })).toBeNull();
    expect(checkStepInput("book", { courier: "dhl-moon", trackingNumber: "CX-1" })).toMatch(/courier/);
    expect(checkStepInput("book", { courier: "postex", trackingNumber: "" })).toMatch(/tracking/);
    expect(checkStepInput("book", { courier: "postex", trackingNumber: "<script>" })).toMatch(/tracking/);
  });
});

describe("order age", () => {
  const now = new Date("2026-12-03T12:00:00Z");
  it.each([
    ["2026-12-03T11:59:40Z", "just now"],
    ["2026-12-03T11:15:00Z", "45 min ago"],
    ["2026-12-02T12:00:00Z", "24 h ago"],
    ["2026-11-30T12:00:00Z", "3 days ago"],
  ])("%s reads as %s", (iso, label) => expect(ageLabel(new Date(iso), now)).toBe(label));
});
