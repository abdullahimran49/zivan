import type { Metadata } from "next";
import { AddStaffForm, StaffRow } from "@/components/admin/staff-forms";
import { listStaff } from "@/lib/admin/staff";
import { isRole } from "@/lib/staff/roles";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Staff" };

const when = new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeZone: "Asia/Karachi" });

export default async function StaffPage() {
  const me = await requireStaff("staff.manage");
  const staff = await listStaff();
  return (
    <>
      <h1 className="font-display text-3xl">Staff</h1>
      <p className="mt-2 max-w-prose text-sm text-stone">
        Owners manage staff and settings. Managers run products, prices and orders. Uploaders add pieces and edit drafts. Packers see orders to pack.
      </p>
      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_360px]">
        <ul className="space-y-4">
          {staff.map((s) => (
            <StaffRow
              key={s.id}
              member={{
                id: s.id,
                name: s.name,
                email: s.email,
                role: isRole(s.role) ? s.role : "PACKER",
                isActive: s.isActive,
                twoFactorEnabled: s.twoFactorEnabled,
                lastSeen: s.sessions[0] ? when.format(s.sessions[0].updatedAt) : null,
              }}
              isMe={s.id === me.id}
            />
          ))}
        </ul>
        <AddStaffForm />
      </div>
    </>
  );
}
