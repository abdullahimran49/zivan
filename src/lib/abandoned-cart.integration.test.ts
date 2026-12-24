import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ABANDON_RULES } from "./abandoned-rules";
import { forgetCheckout, markCheckoutConverted, piecesForRestore, pruneAbandonedCheckouts, rememberCheckout, restoreToken, sendDueReminders } from "./abandoned-cart";
import { db } from "./db";
import { sendNamedTemplate } from "./whatsapp/cloud";

// The real sender, wrapped so a test can make something happen in the middle of a run.
vi.mock("./whatsapp/cloud", async (original) => {
  const real = await original<typeof import("./whatsapp/cloud")>();
  return { ...real, sendNamedTemplate: vi.fn(real.sendNamedTemplate) };
});

/** Abandoned-bag reminders against a real Postgres and the WhatsApp outbox folder. */

const run = randomBytes(4).toString("hex");
const made = { products: [] as string[], phones: [] as string[], carts: [] as string[] };
let categoryId = "";
let variantId = "";
let outbox = "";
const HOUR = 3_600_000;

beforeAll(async () => {
  outbox = await mkdtemp(path.join(tmpdir(), "zivan-reminders-"));
  vi.stubEnv("WHATSAPP_OUTBOX_DIR", outbox);
  categoryId = (await db.category.create({ data: { line: "FASHION", slug: `ab-${run}`, name: `Abandoned ${run}` } })).id;
  const product = await db.product.create({
    data: { line: "FASHION", categoryId, slug: `ab-${run}`, name: `Reminder Hoops ${run}`, status: "LIVE", variants: { create: { sku: `AB-${run}`.toUpperCase(), priceMinor: 185_000, stock: 9, isDefault: true } } },
    include: { variants: true },
  });
  made.products.push(product.id);
  variantId = product.variants[0].id;
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await db.abandonedCheckout.deleteMany({ where: { cartId: { in: made.carts } } });
  await db.customer.deleteMany({ where: { phone: { in: made.phones } } });
  await db.product.deleteMany({ where: { id: { in: made.products } } });
  await db.category.delete({ where: { id: categoryId } });
  await rm(outbox, { recursive: true, force: true });
  await db.$disconnect();
});

const phone = () => {
  const p = `+923${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
  made.phones.push(p);
  return p;
};
const cart = () => {
  const c = randomUUID();
  made.carts.push(c);
  return c;
};

/** A saved checkout, left `hoursAgo` hours ago (the last-change time decides when it is due). */
async function left(hoursAgo: number, p = phone(), c = cart()) {
  await rememberCheckout({ cartId: c, phone: p, name: "Ayesha Khan", lines: [{ variantId, quantity: 1 }] });
  await db.$executeRaw`UPDATE "AbandonedCheckout" SET "updatedAt" = ${new Date(Date.now() - hoursAgo * HOUR)}, "createdAt" = ${new Date(Date.now() - hoursAgo * HOUR)} WHERE "cartId" = ${c}`;
  return { phone: p, cartId: c };
}
const statusOf = async (cartId: string) => (await db.abandonedCheckout.findUniqueOrThrow({ where: { cartId } })).status;
const sentTo = async (p: string) => (await readdir(outbox)).filter((f) => f.includes(p.replace(/\D/g, ""))).length;

describe("abandoned-bag reminders", () => {
  it("saves a checkout with the first name only, and forgets it when the box is unticked", async () => {
    const c = cart();
    await rememberCheckout({ cartId: c, phone: phone(), name: "Ayesha Khan", lines: [{ variantId, quantity: 2 }] });
    expect(await db.abandonedCheckout.findUniqueOrThrow({ where: { cartId: c } })).toMatchObject({ firstName: "Ayesha", status: "PENDING", lines: [{ variantId, quantity: 2 }] });
    await forgetCheckout(c);
    expect(await db.abandonedCheckout.count({ where: { cartId: c } })).toBe(0);
  });

  it("sends one reminder, after an hour and within a day, with a link that refills the bag", async () => {
    const due = await left(2);
    const tooSoon = await left(0.2);
    const tooLate = await left(ABANDON_RULES.withinHours + 1);
    // Two runs at once: the claim lets only one send.
    await Promise.all([sendDueReminders(), sendDueReminders()]);
    expect(await statusOf(due.cartId)).toBe("REMINDED");
    expect(await sentTo(due.phone)).toBe(1);
    expect(await statusOf(tooSoon.cartId)).toBe("PENDING");
    expect(await statusOf(tooLate.cartId)).toBe("PENDING");
    expect(await sentTo(tooSoon.phone) + (await sentTo(tooLate.phone))).toBe(0);

    const file = (await readdir(outbox)).find((f) => f.includes(due.phone.replace(/\D/g, "")))!;
    const message = JSON.parse(await readFile(path.join(outbox, file), "utf8"));
    expect(message.template.name).toBe("bag_reminder");
    const [name, pieces, link] = message.template.components[0].parameters.map((p: { text: string }) => p.text);
    expect([name, pieces]).toEqual(["Ayesha", `Reminder Hoops ${run}`]);
    const token = new URL(link).pathname.split("/").pop()!;
    expect(await piecesForRestore(token)).toMatchObject([{ variantId, quantity: 1, name: `Reminder Hoops ${run}` }]);
    expect(await piecesForRestore(`${token.split(".")[0]}.forged`)).toBeNull();

    // Never twice: running again sends nothing more.
    await sendDueReminders();
    expect(await sentTo(due.phone)).toBe(1);
  });

  it("keeps the record of a reminder another run sent after this one had read it", async () => {
    const first = await left(3);
    const second = await left(2);
    // While this run sends the first reminder, another run starts and sends the second.
    vi.mocked(sendNamedTemplate).mockImplementationOnce(async (...message) => {
      await sendDueReminders();
      return sendNamedTemplate(...message);
    });
    await sendDueReminders();
    for (const { cartId, phone: p } of [first, second]) {
      expect(await statusOf(cartId)).toBe("REMINDED");
      expect(await sentTo(p)).toBe(1);
    }
  });

  it("does not remind a shopper who ordered, a number with cash on delivery off, or one reminded this week", async () => {
    const ordered = await left(2);
    await markCheckoutConverted(ordered.cartId);
    const blockedPhone = phone();
    await db.customer.create({ data: { phone: blockedPhone, codBlocked: true } });
    const blocked = await left(2, blockedPhone);
    const repeat = phone();
    await left(3, repeat);
    await sendDueReminders();
    expect(await sentTo(repeat)).toBe(1);
    const again = await left(2, repeat); // a second bag, same number, same week
    await sendDueReminders();
    expect(await statusOf(ordered.cartId)).toBe("CONVERTED");
    expect(await statusOf(blocked.cartId)).toBe("FAILED");
    expect(await statusOf(again.cartId)).toBe("FAILED");
    expect(await sentTo(blockedPhone)).toBe(0);
    expect(await sentTo(repeat)).toBe(1);
  });

  it("forgets everything a week after it last changed", async () => {
    const old = await left(ABANDON_RULES.keepDays * 24 + 1);
    const recent = await left(2);
    await pruneAbandonedCheckouts();
    expect(await db.abandonedCheckout.count({ where: { cartId: old.cartId } })).toBe(0);
    expect(await db.abandonedCheckout.count({ where: { cartId: recent.cartId } })).toBe(1);
    expect(restoreToken("x")).toMatch(/^x\./);
  });
});
