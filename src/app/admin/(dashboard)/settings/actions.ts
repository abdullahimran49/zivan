"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { readCodForm, readDeliveryForm, readShopForm, readTemplatesForm, type SettingFields } from "@/lib/admin/settings-input";
import { NEVER_SAVED, saveSetting, SettingsError, type Section } from "@/lib/admin/settings";
import { PAGES_TAG } from "@/lib/page-content";
import { SETTINGS_TAG } from "@/lib/settings";
import { requireStaff } from "@/lib/staff/session";
import type { Permission } from "@/lib/staff/roles";

export type SettingsFormState = { error?: string; fields?: SettingFields };

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");
/** A version is "none" or the ISO time of the last save; anything else is refused unread. */
const version = (form: FormData) => {
  const v = str(form.get("version"));
  return v === NEVER_SAVED || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v) ? v : null;
};

const PATHS: Record<Section, string> = { shop: "/admin/settings", delivery: "/admin/settings/delivery", templates: "/admin/settings/messages", cod: "/admin/settings/cod" };

async function save(section: Section, permission: Permission, form: FormData, read: (form: FormData) => { input: unknown } | { fields: SettingFields }): Promise<SettingsFormState> {
  const staff = await requireStaff(permission);
  const expected = version(form);
  if (!expected) return { error: "This page is out of date. Reload it and try again." };
  const result = read(form);
  if ("fields" in result) return { error: "Please check the highlighted fields.", fields: result.fields };
  try {
    await saveSetting(staff, section, result.input as never, expected);
  } catch (error) {
    if (error instanceof SettingsError) return { error: error.message, fields: error.fields };
    throw error;
  }
  updateTag(SETTINGS_TAG);
  // Text pages quote fees and times through placeholders: show the new numbers at once.
  if (section === "delivery") updateTag(PAGES_TAG);
  revalidatePath(PATHS[section]);
  redirect(`${PATHS[section]}?saved=1`);
}

export async function saveShopAction(_prev: SettingsFormState, form: FormData) {
  return save("shop", "settings.edit", form, readShopForm);
}

export async function saveDeliveryAction(_prev: SettingsFormState, form: FormData) {
  return save("delivery", "settings.edit", form, readDeliveryForm);
}

export async function saveTemplatesAction(_prev: SettingsFormState, form: FormData) {
  return save("templates", "settings.messages", form, readTemplatesForm);
}

export async function saveCodAction(_prev: SettingsFormState, form: FormData) {
  return save("cod", "settings.edit", form, readCodForm);
}
