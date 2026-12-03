import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { forbidden, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { can, isRole, type Permission, type Role } from "./roles";

export type Staff = { id: string; name: string; email: string; role: Role; twoFactorEnabled: boolean };

/**
 * The signed-in staff member, read fresh on every request (never cached), so a role change or a
 * deactivation applies at the next click rather than when the session expires. Shared within one
 * request, so the header and the page do not each look it up.
 */
export const getStaff = cache(async function getStaff(): Promise<Staff | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const staff = await db.staffUser.findUnique({
    where: { id: session.user.id },
    select: { id: true, name: true, email: true, role: true, isActive: true, twoFactorEnabled: true },
  });
  if (!staff?.isActive || !isRole(staff.role)) return null;
  return { id: staff.id, name: staff.name, email: staff.email, role: staff.role, twoFactorEnabled: staff.twoFactorEnabled };
});

/**
 * Gate for every staff page and server action. Not signed in: to sign-in. 2FA not set up: to the
 * security page, which is the only page open without it. Role lacks the permission: 403.
 */
export async function requireStaff(permission?: Permission, options: { allowWithout2FA?: boolean } = {}): Promise<Staff> {
  const staff = await getStaff();
  if (!staff) redirect("/admin/sign-in");
  if (!staff.twoFactorEnabled && !options.allowWithout2FA) redirect("/admin/security");
  if (permission && !can(staff.role, permission)) forbidden();
  return staff;
}
