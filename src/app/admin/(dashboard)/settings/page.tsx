import type { Metadata } from "next";
import { ShopForm } from "@/components/admin/settings-forms";
import { savedAtFormat, SettingsTabs } from "@/components/admin/settings-tabs";
import { getSettingForEdit } from "@/lib/admin/settings";
import { can } from "@/lib/staff/roles";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Settings" };

export default async function ShopSettingsPage({ searchParams }: PageProps<"/admin/settings">) {
  const staff = await requireStaff("settings.view");
  const [shop, sp] = await Promise.all([getSettingForEdit("shop"), searchParams]);
  return (
    <div className="max-w-3xl">
      <h1 className="font-display text-3xl">Settings</h1>
      <SettingsTabs current="/admin/settings" />
      <p className="mt-6 text-sm text-stone">
        {shop.savedAt ? `Last saved ${savedAtFormat.format(shop.savedAt)}.` : "Not saved yet: the shop uses the details set when it was launched."}
      </p>
      <div className="mt-6">
        <ShopForm
          key={shop.version}
          shop={shop.value}
          version={shop.version}
          notice={sp.saved ? "Saved. The shop shows the new details now." : undefined}
          readOnly={can(staff.role, "settings.edit") ? undefined : "Only the owner can change shop info."}
        />
      </div>
    </div>
  );
}
