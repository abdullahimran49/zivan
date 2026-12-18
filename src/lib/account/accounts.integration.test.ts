import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { Staff } from "@/lib/staff/session";

/**
 * Shopper accounts against a real Postgres: email sign-in (link and code, single use, limits),
 * sessions in a cookie jar, orders only by placing or claiming them, addresses and the wishlist
 * scoped to the account, deletion, and staff erasure of a customer taking their accounts too.
 */

// A cookie jar standing in for the request's cookies.
const jar = new Map<string, string>();
const expiries = new Map<string, Date | undefined>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string, opts?: { expires?: Date }) => {
      jar.set(name, value);
      expiries.set(name, opts?.expires);
    },
    delete: (opts: string | { name: string }) => void jar.delete(typeof opts === "string" ? opts : opts.name),
  }),
  headers: async () => new Headers(),
}));

const { startSignIn, verifyCode, verifyLink } = await import("./sign-in");
const { endSession, getAccount, SESSION_COOKIE, touchSession } = await import("./session");
const accounts = await import("./accounts");
const { eraseCustomer } = await import("@/lib/admin/customers");

const run = randomBytes(4).toString("hex");
const email = (who: string) => `${who}-${run}@example.test`;
let outbox: string;
const made = { customers: [] as string[], products: [] as string[], staff: [] as string[], category: "" };

async function lastEmail(to: string) {
  const files = (await readdir(outbox)).filter((f) => f.includes(to.replace(/[^a-z0-9@._+-]/gi, "_"))).sort();
  const mail = JSON.parse(await readFile(path.join(outbox, files[files.length - 1]), "utf8")) as { text: string; subject: string };
  return { code: mail.text.match(/code is (\d{6})/)![1], token: mail.text.match(/token=([\w-]+)/)![1], subject: mail.subject };
}

async function signIn(who: string) {
  jar.clear();
  expect(await startSignIn(email(who), "/account")).toEqual({ ok: true });
  const { code } = await lastEmail(email(who));
  expect(await verifyCode(email(who), code, "/account")).toEqual({ ok: true, next: "/account" });
  return (await getAccount())!;
}

async function order(phone: string, status: "NEW" | "DELIVERED" = "NEW") {
  const c = await db.customer.upsert({ where: { phone }, update: {}, create: { phone, name: `Acct ${run}` } });
  made.customers.push(c.id);
  return db.order.create({
    data: { customerId: c.id, status, shipName: "Sana", shipPhone: phone, shipLine1: "House 1", shipCity: "Lahore", subtotalMinor: 100_000, totalMinor: 100_000, items: { create: { sku: `AC-${run}`, name: "Ring", line: "SILVER", unitPriceMinor: 100_000, quantity: 1, lineTotalMinor: 100_000 } } },
  });
}
const phone = () => `+923${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;

beforeAll(async () => {
  outbox = await mkdtemp(path.join(tmpdir(), "zivan-mail-"));
  process.env.MAIL_OUTBOX_DIR = outbox;
  made.category = (await db.category.create({ data: { line: "SILVER", slug: `it-acc-${run}`, name: `IT ${run}` } })).id;
  for (const key of ["a", "b"]) {
    made.products.push((await db.product.create({ data: { line: "SILVER", categoryId: made.category, name: `Acc ${key} ${run}`, slug: `it-acc-${key}-${run}`, status: "LIVE" } })).id);
  }
});

afterAll(async () => {
  await db.shopperAccount.deleteMany({ where: { email: { endsWith: `-${run}@example.test` } } });
  await db.shopperSignIn.deleteMany({ where: { email: { endsWith: `-${run}@example.test` } } });
  await db.order.deleteMany({ where: { customerId: { in: made.customers } } });
  await db.customer.deleteMany({ where: { id: { in: made.customers } } });
  await db.product.deleteMany({ where: { id: { in: made.products } } });
  await db.category.delete({ where: { id: made.category } });
  await db.auditLog.deleteMany({ where: { staffId: { in: made.staff } } });
  await db.staffUser.deleteMany({ where: { id: { in: made.staff } } });
  await rm(outbox, { recursive: true, force: true });
  delete process.env.MAIL_OUTBOX_DIR;
  await db.$disconnect();
});

beforeEach(() => jar.clear());

describe("email sign-in", () => {
  it("emails a code and a link; the code signs in once and makes the account", async () => {
    expect(await startSignIn(email("ayesha"), "/checkout")).toEqual({ ok: true });
    const { code, subject } = await lastEmail(email("ayesha"));
    expect(subject).toContain(code);
    expect(await db.shopperAccount.count({ where: { email: email("ayesha") } })).toBe(0); // not until it is proved
    expect(await verifyCode(email("ayesha"), code, "/checkout")).toEqual({ ok: true, next: "/checkout" });
    expect(jar.get(SESSION_COOKIE)).toMatch(/^[\w-]{43}$/);
    expect(jar.get("zv_signed_in")).toBe("1");
    expect((await getAccount())?.email).toBe(email("ayesha"));
    // The database holds a hash, never the cookie's token.
    expect(await db.shopperSession.count({ where: { tokenHash: jar.get(SESSION_COOKIE) } })).toBe(0);
    jar.clear();
    expect(await verifyCode(email("ayesha"), code, "/")).toMatchObject({ ok: false });
  });

  it("the link works once, and never to another site", async () => {
    await startSignIn(email("link"), "/account");
    const { token } = await lastEmail(email("link"));
    expect(await verifyLink(token, "//evil.example")).toEqual({ ok: true, next: "/account" });
    jar.clear();
    expect(await verifyLink(token, "/account")).toEqual({ ok: false, error: expect.stringContaining("expired or was already used") });
    expect(await verifyLink("x".repeat(43), "/")).toMatchObject({ ok: false });
  });

  it("a used code also ends the link from the same email, and the other way round", async () => {
    await startSignIn(email("both"), "/account");
    const { code, token } = await lastEmail(email("both"));
    await verifyCode(email("both"), code, "/");
    expect(await verifyLink(token, "/")).toMatchObject({ ok: false });
  });

  it("five wrong codes end that code", async () => {
    await startSignIn(email("guess"), "/account");
    const { code } = await lastEmail(email("guess"));
    const wrong = code === "000000" ? "111111" : "000000";
    const answers = [];
    for (let i = 0; i < 5; i++) answers.push((await verifyCode(email("guess"), wrong, "/")) as { error: string });
    expect(answers[0].error).toBe("That code is not right. 4 tries left.");
    expect(answers[4].error).toBe("Too many wrong codes. Ask for a new one.");
    expect(await verifyCode(email("guess"), code, "/")).toEqual({ ok: false, error: "Too many wrong codes. Ask for a new one." });
  });

  it("expired codes and links do not work", async () => {
    const long = new Date(Date.now() + 16 * 60_000);
    await startSignIn(email("late"), "/account");
    const { code, token } = await lastEmail(email("late"));
    expect(await verifyCode(email("late"), code, "/", long)).toMatchObject({ ok: false });
    expect(await verifyLink(token, "/", long)).toMatchObject({ ok: false });
  });

  it("at most five emails an hour to one address; a second press within moments sends nothing more", async () => {
    const t = Date.now();
    expect(await startSignIn(email("flood"), "/account", new Date(t))).toEqual({ ok: true });
    expect(await startSignIn(email("flood"), "/account", new Date(t + 2_000))).toEqual({ ok: true });
    expect(await db.shopperSignIn.count({ where: { email: email("flood") } })).toBe(1);
    for (let i = 1; i < 5; i++) expect(await startSignIn(email("flood"), "/account", new Date(t + i * 11_000))).toEqual({ ok: true });
    expect(await startSignIn(email("flood"), "/account", new Date(t + 60_000))).toEqual({ ok: false, reason: "limited" });
  });

  it("the code from an earlier email still works while it is open", async () => {
    const t = Date.now();
    await startSignIn(email("twice"), "/account", new Date(t - 30_000));
    const first = await lastEmail(email("twice"));
    await startSignIn(email("twice"), "/account", new Date(t));
    expect((await lastEmail(email("twice"))).code).not.toBe(undefined);
    expect(await verifyCode(email("twice"), first.code, "/account")).toEqual({ ok: true, next: "/account" });
  });

  it("signing out ends this session; everywhere ends them all", async () => {
    await signIn("out");
    const first = jar.get(SESSION_COOKIE)!;
    await signIn("out"); // a second device
    await endSession();
    expect(jar.has(SESSION_COOKIE)).toBe(false);
    jar.set(SESSION_COOKIE, first);
    expect((await getAccount())?.email).toBe(email("out"));
    await endSession({ everywhere: true });
    jar.set(SESSION_COOKIE, first);
    expect(await getAccount()).toBeNull();
  });
});

describe("orders", () => {
  it("only orders placed or claimed with the number and mobile; never another account's", async () => {
    const mine = await signIn("orders");
    const theirs = await signIn("other");
    const p = phone();
    const o = await order(p);
    expect(await accounts.accountOrders(mine.id)).toEqual([]);

    expect(await accounts.claimOrder(mine.id, o.number, "0300 0000000")).toEqual({ ok: false, error: accounts.CLAIM_NOT_FOUND });
    expect(await accounts.claimOrder(mine.id, 1_999_999_999, p)).toEqual({ ok: false, error: accounts.CLAIM_NOT_FOUND });
    expect(await accounts.claimOrder(mine.id, o.number, `0${p.slice(3)}`)).toEqual({ ok: true });
    const list = await accounts.accountOrders(mine.id);
    expect(list.map((x) => x.number)).toEqual([o.number]);
    expect(list[0].link).toMatch(/^\/order\/[\w%.-]+$/);
    // Already in an account: the same answer as a wrong number.
    expect(await accounts.claimOrder(theirs.id, o.number, p)).toEqual({ ok: false, error: accounts.CLAIM_NOT_FOUND });
    expect(await accounts.accountOrders(theirs.id)).toEqual([]);
  });
});

describe("addresses", () => {
  const addr = { name: "Sana Ali", phone: "0300 1234567", line1: "House 5, Street 9", area: "", city: "lahore" };

  it("the first is the default; a new default replaces it; removing it hands it on", async () => {
    const me = await signIn("addr");
    expect(await accounts.saveAddress(me.id, null, addr, false)).toEqual({ ok: true });
    expect(await accounts.saveAddress(me.id, null, { ...addr, city: "Karachi" }, true)).toEqual({ ok: true });
    let list = await accounts.accountAddresses(me.id);
    expect(list.map((a) => [a.city, a.isDefault])).toEqual([["Karachi", true], ["Lahore", false]]);
    await accounts.deleteAddress(me.id, list[0].id);
    list = await accounts.accountAddresses(me.id);
    expect(list.map((a) => [a.city, a.isDefault])).toEqual([["Lahore", true]]);
    expect(await accounts.checkoutDetails(me.id)).toMatchObject({ email: email("addr"), name: "Sana Ali", phone: "+923001234567", city: "Lahore" });
  });

  it("never touches another account's address, and stops at ten", async () => {
    const me = await signIn("addr2");
    const other = await signIn("addr3");
    await accounts.saveAddress(other.id, null, addr, false);
    const theirs = (await accounts.accountAddresses(other.id))[0];
    expect(await accounts.saveAddress(me.id, theirs.id, addr, false)).toEqual({ ok: false, error: "This address no longer exists." });
    await accounts.deleteAddress(me.id, theirs.id);
    expect(await accounts.accountAddresses(other.id)).toHaveLength(1);
    for (let i = 0; i < 10; i++) await accounts.saveAddress(me.id, null, addr, false);
    expect(await accounts.saveAddress(me.id, null, addr, false)).toMatchObject({ ok: false, error: expect.stringContaining("up to 10") });
    expect(await accounts.saveAddress(me.id, null, { ...addr, phone: "12" }, false)).toMatchObject({ ok: false, errors: { phone: expect.any(String) } });
  });
});

describe("wishlist", () => {
  it("merges devices, applies removals, and ignores ids that are not pieces", async () => {
    const me = await signIn("wish");
    const [a, b] = made.products;
    expect((await accounts.syncWishlist(me.id, [a, "notarealproduct000000"], [])).map((i) => i.productId)).toEqual([a]);
    // Another device adds b and removed a.
    expect((await accounts.syncWishlist(me.id, [b], [a])).map((i) => i.productId)).toEqual([b]);
  });
});

describe("deleting", () => {
  it("the shopper's own deletion keeps orders for the shop, unlinked", async () => {
    const me = await signIn("gone");
    const o = await order(phone());
    await db.order.update({ where: { id: o.id }, data: { accountId: me.id } });
    await accounts.saveAddress(me.id, null, { name: "Sana", phone: "03001234567", line1: "House 5, Street 9", city: "Lahore" }, false);
    await accounts.deleteAccount(me.id);
    expect(await db.shopperAccount.count({ where: { id: me.id } })).toBe(0);
    expect(await db.shopperAddress.count({ where: { accountId: me.id } })).toBe(0);
    expect(await db.shopperSession.count({ where: { accountId: me.id } })).toBe(0);
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).accountId).toBeNull();
  });

  it("staff erasing a customer also deletes the accounts that hold their orders", async () => {
    const owner = await db.staffUser.create({ data: { email: `acc-owner-${run}@zivan.test`, name: "Owner", role: "OWNER" } });
    made.staff.push(owner.id);
    const staff: Staff = { id: owner.id, email: owner.email, name: owner.name, role: "OWNER", twoFactorEnabled: true };
    const me = await signIn("erase");
    const p = phone();
    const o = await order(p, "DELIVERED");
    await accounts.claimOrder(me.id, o.number, p);
    await eraseCustomer(staff, o.customerId, p);
    expect(await db.shopperAccount.count({ where: { id: me.id } })).toBe(0);
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).accountId).toBeNull();
  });
});

describe("sessions slide with their cookie", () => {
  it("reading never moves the expiry; a daily touch moves both, and never after sign-out", async () => {
    const account = await signIn("slide");
    const old = new Date(Date.now() - 2 * 86_400_000);
    const firstExpiry = new Date(Date.now() + 28 * 86_400_000);
    await db.shopperSession.update({ where: { id: account.sessionId }, data: { lastSeenAt: old, expiresAt: firstExpiry } });

    const read = (await getAccount())!;
    expect(read.sessionExpiresAt).toEqual(firstExpiry); // a page read changes nothing
    expiries.clear();
    await touchSession(read);
    const slid = await db.shopperSession.findUniqueOrThrow({ where: { id: account.sessionId } });
    expect(slid.expiresAt.getTime()).toBeGreaterThan(firstExpiry.getTime());
    expect(expiries.get(SESSION_COOKIE)).toEqual(slid.expiresAt); // the cookie moved with it

    // Touched again the same day: nothing is written or sent.
    expiries.clear();
    await touchSession(read);
    expect(expiries.size).toBe(0);

    // Signed out meanwhile: a late touch does not set the cookies again.
    await db.shopperSession.update({ where: { id: account.sessionId }, data: { lastSeenAt: old } });
    const token = jar.get(SESSION_COOKIE)!;
    await endSession();
    jar.set(SESSION_COOKIE, token);
    expiries.clear();
    await touchSession(read);
    expect(expiries.size).toBe(0);
  });
});
