"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { readDiscountForm } from "@/lib/admin/discount-input";
import { archiveDiscount, createDiscount, deleteDiscount, DiscountError, updateDiscount } from "@/lib/admin/discounts";
import { DISCOUNTS_TAG } from "@/lib/discount-offers";
import { requireStaff } from "@/lib/staff/session";

export type DiscountFormState = { error?: string; fields?: Record<string, string>; saved?: string };
export type DiscountActionState = { error?: string };

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");
/** Ids are cuids; anything else is not ours, so it is never sent to the database. */
const ID = /^[a-z0-9]{10,40}$/;
const id = (v: FormDataEntryValue | null) => (ID.test(str(v)) ? str(v) : "");

/** Product pages show automatic sales (cached): refresh them, and the desk. */
function refresh(discountId?: string) {
  updateTag(DISCOUNTS_TAG);
  revalidatePath("/admin/discounts");
  if (discountId) revalidatePath(`/admin/discounts/${discountId}`);
}

export async function saveDiscountAction(_prev: DiscountFormState, form: FormData): Promise<DiscountFormState> {
  const staff = await requireStaff("discounts.manage");
  const discountId = id(form.get("id"));
  if (str(form.get("id")) && !discountId) return { error: "This discount no longer exists." };
  const read = readDiscountForm(form);
  if ("fields" in read) return { error: read.fields.form ?? "Please check the highlighted fields.", fields: read.fields };

  let created: string | null = null;
  try {
    if (discountId) await updateDiscount(staff, discountId, read.input, str(form.get("updatedAt")) || null);
    else created = (await createDiscount(staff, read.input)).id;
  } catch (error) {
    if (error instanceof DiscountError) return { error: error.message, fields: error.fields };
    throw error;
  }
  refresh(discountId || undefined);
  if (created) redirect(`/admin/discounts/${created}?created=1`);
  return { saved: "Saved. Checkout uses the change now." };
}

/** Archive, bring back, or delete (never-used discounts only, after ticking to confirm). */
export async function discountAction(_prev: DiscountActionState, form: FormData): Promise<DiscountActionState> {
  const staff = await requireStaff("discounts.manage");
  const discountId = id(form.get("id"));
  if (!discountId) return { error: "This discount no longer exists." };
  const op = str(form.get("op"));
  try {
    if (op === "archive" || op === "restore") await archiveDiscount(staff, discountId, op === "archive");
    else if (op === "delete") {
      if (str(form.get("confirm")) !== "delete") return { error: "Tick the box to confirm, then delete." };
      await deleteDiscount(staff, discountId);
    } else return { error: "Unknown action." };
  } catch (error) {
    if (error instanceof DiscountError) return { error: error.message };
    throw error;
  }
  refresh(op === "delete" ? undefined : discountId);
  if (op === "delete") redirect("/admin/discounts?deleted=1");
  redirect(`/admin/discounts/${discountId}?${op === "archive" ? "archived" : "restored"}=1`);
}
