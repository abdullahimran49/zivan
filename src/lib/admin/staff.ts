import "server-only";
import { randomBytes } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/staff/audit";
import type { Role } from "@/lib/staff/roles";
import type { Staff } from "@/lib/staff/session";

/**
 * Staff accounts, managed by the Owner. New staff and resets get a one-time password, shown to the
 * Owner once and passed on in person; the staff member changes it and sets up 2FA at first sign-in.
 */
export class StaffError extends Error {}

/** 16 readable characters: no 0/O or 1/l/I to misread when passed on by hand. */
export function oneTimePassword() {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(16);
  const chars = [...bytes].map((b) => alphabet[b % alphabet.length]).join("");
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}-${chars.slice(12)}`;
}

export const listStaff = () =>
  db.staffUser.findMany({
    orderBy: [{ isActive: "desc" }, { role: "asc" }, { name: "asc" }],
    select: { id: true, name: true, email: true, role: true, isActive: true, twoFactorEnabled: true, sessions: { select: { updatedAt: true }, orderBy: { updatedAt: "desc" }, take: 1 } },
  });

async function assertOwnersRemain(tx: Prisma.TransactionClient, changingId: string) {
  // Lock the active owners so two changes at once cannot both remove "the other" owner.
  const owners = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "StaffUser" WHERE role = 'OWNER' AND "isActive" = true FOR UPDATE`;
  if (owners.every((o) => o.id === changingId)) throw new StaffError("The store needs at least one active Owner.");
}

export async function addStaff(owner: Staff, input: { name: string; email: string; role: Role }) {
  const password = oneTimePassword();
  const hash = await hashPassword(password);
  try {
    const user = await db.$transaction(async (tx) => {
      const user = await tx.staffUser.create({ data: { name: input.name, email: input.email, role: input.role, emailVerified: true } });
      await tx.staffAccount.create({ data: { userId: user.id, accountId: user.id, providerId: "credential", password: hash } });
      await audit(tx, { staffId: owner.id, action: "staff.add", entity: "StaffUser", entityId: user.id, after: { name: input.name, email: input.email, role: input.role } });
      return user;
    });
    return { user, password };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new StaffError("Someone already has that email address.");
    throw error;
  }
}

export async function changeRole(owner: Staff, id: string, role: Role) {
  if (id === owner.id) throw new StaffError("You cannot change your own role. Ask another Owner.");
  await db.$transaction(async (tx) => {
    const before = await tx.staffUser.findUnique({ where: { id } });
    if (!before) throw new StaffError("That account no longer exists.");
    if (before.role === role) return;
    if (before.role === "OWNER") await assertOwnersRemain(tx, id);
    await tx.staffUser.update({ where: { id }, data: { role } });
    await audit(tx, { staffId: owner.id, action: "staff.role", entity: "StaffUser", entityId: id, before: { role: before.role }, after: { role } });
  });
}

export async function setActive(owner: Staff, id: string, active: boolean) {
  if (id === owner.id) throw new StaffError("You cannot deactivate your own account.");
  await db.$transaction(async (tx) => {
    const before = await tx.staffUser.findUnique({ where: { id } });
    if (!before) throw new StaffError("That account no longer exists.");
    if (!active && before.role === "OWNER") await assertOwnersRemain(tx, id);
    await tx.staffUser.update({ where: { id }, data: { isActive: active } });
    if (!active) await tx.staffSession.deleteMany({ where: { userId: id } }); // signed out everywhere at once
    await audit(tx, { staffId: owner.id, action: active ? "staff.reactivate" : "staff.deactivate", entity: "StaffUser", entityId: id });
  });
}

/** New one-time password, 2FA removed, signed out everywhere: for a forgotten password or a lost phone. */
export async function resetSignIn(owner: Staff, id: string) {
  if (id === owner.id) throw new StaffError("Change your own password on the security page.");
  const password = oneTimePassword();
  const hash = await hashPassword(password);
  await db.$transaction(async (tx) => {
    const user = await tx.staffUser.findUnique({ where: { id } });
    if (!user) throw new StaffError("That account no longer exists.");
    const credential = await tx.staffAccount.findFirst({ where: { userId: id, providerId: "credential" } });
    if (credential) await tx.staffAccount.update({ where: { id: credential.id }, data: { password: hash } });
    else await tx.staffAccount.create({ data: { userId: id, accountId: id, providerId: "credential", password: hash } });
    await tx.staffTwoFactor.deleteMany({ where: { userId: id } });
    await tx.staffUser.update({ where: { id }, data: { twoFactorEnabled: false } });
    await tx.staffSession.deleteMany({ where: { userId: id } });
    await audit(tx, { staffId: owner.id, action: "staff.reset", entity: "StaffUser", entityId: id });
  });
  return { password };
}
