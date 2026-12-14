"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { addStaff, changeRole, resetSignIn, setActive, StaffError } from "@/lib/admin/staff";
import { roles } from "@/lib/staff/roles";
import { requireStaff } from "@/lib/staff/session";

export type StaffActionState = { error?: string; fields?: Record<string, string>; password?: { name: string; email: string; value: string }; done?: string };

const newStaff = z.object({
  name: z.string().trim().min(2, "Enter their name.").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(200),
  role: z.enum(roles, { error: "Choose a role." }),
});

export async function addStaffAction(_prev: StaffActionState, form: FormData): Promise<StaffActionState> {
  const owner = await requireStaff("staff.manage");
  const parsed = newStaff.safeParse({ name: form.get("name"), email: form.get("email"), role: form.get("role") });
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const i of parsed.error.issues) fields[String(i.path[0])] ??= i.message;
    return { error: "Please check the highlighted fields.", fields };
  }
  try {
    const { user, password } = await addStaff(owner, parsed.data);
    revalidatePath("/admin/staff");
    return { password: { name: user.name, email: user.email, value: password } };
  } catch (error) {
    if (error instanceof StaffError) return { error: error.message, fields: { email: error.message } };
    throw error;
  }
}

/** One form per staff row; the pressed button says what to do. */
export async function manageStaffAction(_prev: StaffActionState, form: FormData): Promise<StaffActionState> {
  const owner = await requireStaff("staff.manage");
  const id = String(form.get("id") ?? "");
  const op = String(form.get("op") ?? "");
  try {
    if (op === "role") {
      const role = z.enum(roles).safeParse(form.get("role"));
      if (!role.success) return { error: "Choose a role." };
      await changeRole(owner, id, role.data);
      revalidatePath("/admin/staff");
      return { done: "Role changed." };
    }
    if (op === "deactivate" || op === "reactivate") {
      await setActive(owner, id, op === "reactivate");
      revalidatePath("/admin/staff");
      return { done: op === "deactivate" ? "Deactivated and signed out everywhere." : "Reactivated." };
    }
    if (op === "reset") {
      const { password } = await resetSignIn(owner, id);
      revalidatePath("/admin/staff");
      return { password: { name: String(form.get("name") ?? ""), email: String(form.get("email") ?? ""), value: password } };
    }
    return { error: "Unknown action." };
  } catch (error) {
    if (error instanceof StaffError) return { error: error.message };
    throw error;
  }
}
