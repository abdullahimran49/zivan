import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { moveOrder } from "../admin/orders";
import { db } from "../db";
import { placeCodOrder, priceLines, totalsFor } from "../orders";
import { getStoreSettings } from "../settings";
import type { Staff } from "../staff/session";
import { applyReply, applyStatuses, deliverMessage, deliverSoon, GRACE_MS, MAX_ATTEMPTS, QUICK_RETRY_MS, resendMessage, sendPendingMessages } from "./messages";
import { CANCEL_BUTTON, CONFIRM_BUTTON } from "./templates";

/**
 * WhatsApp order messages against a real Postgres, with messages written to a temporary outbox
 * folder instead of Meta. Everything created here is removed afterwards.
 */

const run = randomBytes(4).toString("hex");
const made = { staff: [] as string[], products: [] as string[], phones: [] as string[] };
let categoryId = "";
let outbox = "";

beforeAll(async () => {
  outbox = await mkdtemp(path.join(tmpdir(), "zivan-wa-"));
  process.env.WHATSAPP_OUTBOX_DIR = outbox;
  categoryId = (await db.category.create({ data: { line: "FASHION", slug: `wa-${run}`, name: `WhatsApp ${run}` } })).id;
});

afterAll(async () => {
  delete process.env.WHATSAPP_OUTBOX_DIR;
  await rm(outbox, { recursive: true, force: true });
  await db.order.deleteMany({ where: { shipPhone: { in: made.phones } } });
  await db.address.deleteMany({ where: { phone: { in: made.phones } } });
  await db.customer.deleteMany({ where: { phone: { in: made.phones } } });
  await db.product.deleteMany({ where: { id: { in: made.products } } });
  await db.category.delete({ where: { id: categoryId } });
  await db.auditLog.deleteMany({ where: { staffId: { in: made.staff } } });
  await db.staffUser.deleteMany({ where: { id: { in: made.staff } } });
  await db.$disconnect();
});

async function owner(): Promise<Staff> {
  const u = await db.staffUser.create({ data: { email: `wa-${run}-${randomBytes(3).toString("hex")}@zivan.test`, name: "WA Owner", role: "OWNER", twoFactorEnabled: true } });
  made.staff.push(u.id);
  return { id: u.id, name: u.name, email: u.email, role: "OWNER", twoFactorEnabled: true };
}

function phone() {
  const p = `+923${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
  made.phones.push(p);
  return p;
}

/** An order for one piece (stock 3); returns its id, number, phone and the variant. */
async function order(p = phone()) {
  const slug = `wa-${run}-${randomBytes(3).toString("hex")}`;
  const product = await db.product.create({
    data: { line: "FASHION", categoryId, slug, name: `Piece ${slug}`, status: "LIVE", variants: { create: { sku: slug.toUpperCase(), priceMinor: 1_850_00, stock: 3, isDefault: true } } },
    include: { variants: true },
  });
  made.products.push(product.id);
  const lines = [{ variantId: product.variants[0].id, quantity: 1 }];
  const total = totalsFor(await priceLines(lines), await getStoreSettings()).totalMinor;
  const placed = await placeCodOrder({ cartId: randomUUID(), lines, expectedTotalMinor: total, shopper: { name: "Hina Test", phone: p, city: "Karachi", line1: "House 4, Street 9", area: "Clifton", giftWrap: false } });
  return { ...placed, phone: p, variantId: product.variants[0].id };
}

const message = (orderId: string, kind: "CONFIRM" | "SHIPPED") => db.whatsAppMessage.findUniqueOrThrow({ where: { orderId_kind: { orderId, kind } } });
const sentTo = async (digits: string) => {
  const files = (await readdir(outbox)).filter((f) => f.includes(`-${digits}-`)).sort();
  return Promise.all(files.map(async (f) => JSON.parse(await readFile(path.join(outbox, f), "utf8")) as { id: string; template: { name: string; components: { parameters: { text: string }[] }[] } }));
};
const digits = (p: string) => p.slice(1);

describe("sending", () => {
  it("queues the confirmation with the order, sends it once, and never twice", async () => {
    const o = await order();
    expect(await message(o.id, "CONFIRM")).toMatchObject({ status: "QUEUED", attempts: 0 });
    expect(await deliverMessage(o.id, "CONFIRM")).toBe("SENT");
    expect(await deliverMessage(o.id, "CONFIRM")).toBe("SENT");
    const row = await message(o.id, "CONFIRM");
    expect(row).toMatchObject({ status: "SENT", attempts: 1 });
    expect(row.waMessageId).toMatch(/^wamid\./);
    const sent = await sentTo(digits(o.phone));
    expect(sent).toHaveLength(1);
    expect(sent[0].template.components[0].parameters.map((p) => p.text)).toEqual(["Hina", `ZV-${o.number}`, expect.stringContaining("Piece"), "Rs 2,100", "Karachi"]);
  });

  describe("when WhatsApp fails", () => {
    /** Real sending, with Meta's answers in this order. */
    function meta(...answers: Response[]) {
      vi.stubEnv("WHATSAPP_OUTBOX_DIR", "");
      vi.stubEnv("WHATSAPP_TOKEN", "test");
      vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "1");
      const calls = vi.fn(async () => answers.shift() ?? new Response("{}", { status: 503 }));
      vi.stubGlobal("fetch", calls);
      return calls;
    }
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    });

    it("tries again within seconds, so the customer does not wait for the cron job", async () => {
      const o = await order();
      const calls = meta(new Response("{}", { status: 503 }), Response.json({ messages: [{ id: `wamid.${run}-retry` }] }));
      expect(await deliverSoon(o.id, "CONFIRM", [1, 1])).toBe("SENT");
      expect(calls).toHaveBeenCalledTimes(2);
      expect(await message(o.id, "CONFIRM")).toMatchObject({ status: "SENT", attempts: 2, error: null });
    });

    it("leaves the last try for the cron job in a longer outage", async () => {
      const o = await order();
      const calls = meta();
      expect(await deliverSoon(o.id, "CONFIRM", [1, 1])).toBe("FAILED");
      expect(calls).toHaveBeenCalledTimes(3);
      expect((await message(o.id, "CONFIRM")).attempts).toBe(MAX_ATTEMPTS - 1);
    });

    it("finishes its quick tries well before the cron job may take over", () => {
      const slowest = QUICK_RETRY_MS.reduce((a, b) => a + b, 0) + (QUICK_RETRY_MS.length + 1) * 10_000;
      expect(GRACE_MS).toBeGreaterThan(slowest * 2);
    });

    it("does not repeat a failure that cannot pass", async () => {
      const o = await order();
      const calls = meta(Response.json({ error: { code: 131026, message: "Not on WhatsApp" } }, { status: 400 }));
      expect(await deliverSoon(o.id, "CONFIRM", [1, 1])).toBe("FAILED");
      expect(calls).toHaveBeenCalledTimes(1);
    });
  });

  it("sends from two places at once only once", async () => {
    const o = await order();
    const results = await Promise.all([deliverMessage(o.id, "CONFIRM"), deliverMessage(o.id, "CONFIRM")]);
    expect(results.filter((r) => r === "SENT")).toHaveLength(1);
    expect(await sentTo(digits(o.phone))).toHaveLength(1);
  });

  it("skips, with a reason for staff, when WhatsApp is not set up here", async () => {
    const o = await order();
    delete process.env.WHATSAPP_OUTBOX_DIR;
    try {
      expect(await deliverMessage(o.id, "CONFIRM")).toBe("SKIPPED");
    } finally {
      process.env.WHATSAPP_OUTBOX_DIR = outbox;
    }
    expect((await message(o.id, "CONFIRM")).error).toMatch(/not set up/);
    // Staff "Send again" once it is set up.
    expect(await resendMessage(o.id, "CONFIRM")).toBe("SENT");
  });

  it("does not send a confirmation for an order staff already confirmed", async () => {
    const staff = await owner();
    const o = await order();
    await moveOrder(staff, o.id, "confirm");
    expect(await deliverMessage(o.id, "CONFIRM")).toBe("SKIPPED");
    expect(await sentTo(digits(o.phone))).toHaveLength(0);
  });

  it("sends the tracking number when the parcel is booked", async () => {
    const staff = await owner();
    const o = await order();
    await moveOrder(staff, o.id, "confirm");
    await moveOrder(staff, o.id, "pack");
    await moveOrder(staff, o.id, "book", { courier: "postex", trackingNumber: "px-778899" });
    expect(await deliverMessage(o.id, "SHIPPED")).toBe("SENT");
    const shipped = (await sentTo(digits(o.phone))).find((m) => m.template.name === "order_shipped")!;
    expect(shipped.template.components[0].parameters.map((p) => p.text)).toEqual(["Hina", `ZV-${o.number}`, "PostEx", "PX-778899", "Rs 2,100"]);
  });

  it("lets the cron job send what was left queued, but not messages that failed for good", async () => {
    const o = await order();
    const stale = await order();
    await db.whatsAppMessage.updateMany({ where: { orderId: { in: [o.id, stale.id] } }, data: { createdAt: new Date(Date.now() - 5 * 60_000) } });
    await db.whatsAppMessage.update({ where: { orderId_kind: { orderId: stale.id, kind: "CONFIRM" } }, data: { status: "FAILED", attempts: MAX_ATTEMPTS, error: "(#131026) Unable to deliver message" } });
    await sendPendingMessages();
    expect((await message(o.id, "CONFIRM")).status).toBe("SENT");
    expect((await message(stale.id, "CONFIRM")).status).toBe("FAILED");
  });
});

describe("webhooks", () => {
  it("moves delivery statuses forward only", async () => {
    const o = await order();
    await deliverMessage(o.id, "CONFIRM");
    const id = (await message(o.id, "CONFIRM")).waMessageId!;
    await applyStatuses([{ id, status: "READ" }]);
    await applyStatuses([{ id, status: "DELIVERED" }, { id, status: "FAILED", error: "late" }, { id: "wamid.unknown", status: "READ" }]);
    expect(await message(o.id, "CONFIRM")).toMatchObject({ status: "READ", error: null });
  });

  it("confirms the order when its customer taps Confirm, and ignores taps from other numbers", async () => {
    const o = await order();
    await deliverMessage(o.id, "CONFIRM");
    const contextId = (await message(o.id, "CONFIRM")).waMessageId!;
    await applyReply({ contextId, from: "923009999999", text: CONFIRM_BUTTON });
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("NEW");

    await applyReply({ contextId, from: digits(o.phone), text: CONFIRM_BUTTON });
    const saved = await db.order.findUniqueOrThrow({ where: { id: o.id }, include: { history: { orderBy: { createdAt: "asc" } } } });
    expect(saved).toMatchObject({ status: "CONFIRMED", confirmedVia: "whatsapp" });
    expect(saved.history.at(-1)).toMatchObject({ to: "CONFIRMED", actor: "customer", note: "Confirmed on WhatsApp" });
    expect(await message(o.id, "CONFIRM")).toMatchObject({ reply: CONFIRM_BUTTON });

    // A Cancel tap after that leaves a confirmed order for staff.
    expect(await applyReply({ contextId, from: digits(o.phone), text: CANCEL_BUTTON })).toEqual({ stockChanged: false });
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("CONFIRMED");
  });

  it("cancels the order and puts its piece back when the customer taps Cancel", async () => {
    const o = await order();
    await deliverMessage(o.id, "CONFIRM");
    const contextId = (await message(o.id, "CONFIRM")).waMessageId!;
    expect(await applyReply({ contextId, from: digits(o.phone), text: CANCEL_BUTTON })).toEqual({ stockChanged: true });
    const saved = await db.order.findUniqueOrThrow({ where: { id: o.id } });
    expect(saved).toMatchObject({ status: "CANCELLED", closedReason: "Customer cancelled" });
    expect((await db.variant.findUniqueOrThrow({ where: { id: o.variantId } })).stock).toBe(3);
  });

  it("keeps an order with its advance due waiting, but records the tap", async () => {
    const p = phone();
    await db.customer.create({ data: { phone: p, name: "Refuser", refusalCount: 2 } });
    const o = await order(p);
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).advanceMinor).toBeGreaterThan(0);
    await deliverMessage(o.id, "CONFIRM");
    await applyReply({ contextId: (await message(o.id, "CONFIRM")).waMessageId!, from: digits(p), text: CONFIRM_BUTTON });
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("NEW");
    expect((await message(o.id, "CONFIRM")).reply).toBe(CONFIRM_BUTTON);
  });

  it("ignores taps on unknown messages and buttons it does not know", async () => {
    const o = await order();
    await deliverMessage(o.id, "CONFIRM");
    const contextId = (await message(o.id, "CONFIRM")).waMessageId!;
    await applyReply({ contextId: "wamid.nothing", from: digits(o.phone), text: CONFIRM_BUTTON });
    await applyReply({ contextId, from: digits(o.phone), text: "Talk to someone" });
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("NEW");
    expect((await message(o.id, "CONFIRM")).reply).toBeNull();
  });
});
