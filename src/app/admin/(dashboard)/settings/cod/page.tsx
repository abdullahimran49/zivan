import type { Metadata } from "next";
import { CodForm } from "@/components/admin/settings-forms";
import { savedAtFormat, SettingsTabs } from "@/components/admin/settings-tabs";
import { getSettingForEdit } from "@/lib/admin/settings";
import { can } from "@/lib/staff/roles";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Cash on delivery settings" };

export default async function CodSettingsPage({ searchParams }: PageProps<"/admin/settings/cod">) {
  const staff = await requireStaff("settings.view");
  const [cod, sp] = await Promise.all([getSettingForEdit("cod"), searchParams]);
  return (
    <div className="max-w-3xl">
      <h1 className="font-display text-3xl">Settings</h1>
      <SettingsTabs current="/admin/settings/cod" />
      <p className="mt-6 text-sm text-stone">
        {cod.savedAt ? `Last saved ${savedAtFormat.format(cod.savedAt)}.` : "Not saved yet: these are the launch defaults."} New rules apply to orders placed from now on.
      </p>
      <div className="mt-6">
        <CodForm
          key={cod.version}
          cod={cod.value}
          version={cod.version}
          notice={sp.saved ? "Saved. New orders use these rules now." : undefined}
          readOnly={can(staff.role, "settings.edit") ? undefined : "Only the owner can change the cash-on-delivery rules."}
        />
      </div>
    </div>
  );
}
