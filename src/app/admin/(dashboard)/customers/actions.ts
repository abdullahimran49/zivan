"use server";

import { revalidatePath, updateTag } from "next/cache";
import { CATALOG_TAG } from "@/lib/catalog";
import { CustomerError, eraseCustomer, setCustomerTags } from "@/lib/admin/customers";
import { requireStaff } from "@/lib/staff/session";

export type CustomerActionResult = { error?: string; done?: string };

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");
/** Ids are cuids; anything else is not ours, so it is never sent to the database. */
const ID = /^[a-z0-9]{10,40}$/;

async function attempt(work: () => Promise<string>): Promise<CustomerActionResult> {
  try {
    return { done: await work() };
  } catch (error) {
    if (error instanceof CustomerError) return { error: error.message };
    throw error;
  }
}

export async function saveTagsAction(form: FormData): Promise<CustomerActionResult> {
  const staff = await requireStaff("customers.view");
  const id = str(form.get("id"));
  if (!ID.test(id)) return { error: "This customer no longer exists." };
  return attempt(async () => {
    await setCustomerTags(staff, id, str(form.get("tags")).slice(0, 500), str(form.get("version")));
    revalidatePath(`/admin/customers/${id}`);
    revalidatePath("/admin/customers");
    return "Tags saved.";
  });
}

export async function eraseCustomerAction(form: FormData): Promise<CustomerActionResult> {
  const staff = await requireStaff("customers.privacy");
  const id = str(form.get("id"));
  if (!ID.test(id)) return { error: "This customer no longer exists." };
  return attempt(async () => {
    const { orders, keptPhone } = await eraseCustomer(staff, id, str(form.get("confirm")).slice(0, 40));
    revalidatePath("/admin/customers");
    revalidatePath(`/admin/customers/${id}`);
    // Their reviews were deleted: product pages must stop showing them, and their stars.
    updateTag(CATALOG_TAG);
    const kept = keptPhone ? " The number stays on the no-cash-on-delivery list, with nothing else beside it." : "";
    return `Personal details erased. ${orders} ${orders === 1 ? "order keeps" : "orders keep"} amounts and city only.${kept}`;
  });
}
