import type { Metadata } from "next";
import { DeliveryForm } from "@/components/admin/settings-forms";
import { savedAtFormat, SettingsTabs } from "@/components/admin/settings-tabs";
import { getSettingForEdit } from "@/lib/admin/settings";
import { can } from "@/lib/staff/roles";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Delivery settings" };

export default async function DeliverySettingsPage({ searchParams }: PageProps<"/admin/settings/delivery">) {
  const staff = await requireStaff("settings.view");
  const [delivery, sp] = await Promise.all([getSettingForEdit("delivery"), searchParams]);
  return (
    <div className="max-w-3xl">
      <h1 className="font-display text-3xl">Settings</h1>
      <SettingsTabs current="/admin/settings/delivery" />
      <p className="mt-6 text-sm text-stone">
        {delivery.savedAt ? `Last saved ${savedAtFormat.format(delivery.savedAt)}.` : "Not saved yet: these are the launch defaults."} New fees apply to orders placed from now on.
      </p>
      <div className="mt-6">
        <DeliveryForm
          key={delivery.version}
          delivery={delivery.value}
          version={delivery.version}
          notice={sp.saved ? "Saved. Checkout and the shipping page use the new fees now." : undefined}
          readOnly={can(staff.role, "settings.edit") ? undefined : "Only the owner can change delivery fees and zones."}
        />
      </div>
    </div>
  );
}
