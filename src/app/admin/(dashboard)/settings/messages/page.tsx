import type { Metadata } from "next";
import { TemplatesForm } from "@/components/admin/settings-forms";
import { savedAtFormat, SettingsTabs } from "@/components/admin/settings-tabs";
import { getSettingForEdit } from "@/lib/admin/settings";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "WhatsApp messages" };

export default async function MessageSettingsPage({ searchParams }: PageProps<"/admin/settings/messages">) {
  await requireStaff("settings.messages");
  const [templates, sp] = await Promise.all([getSettingForEdit("templates"), searchParams]);
  return (
    <div className="max-w-3xl">
      <h1 className="font-display text-3xl">Settings</h1>
      <SettingsTabs current="/admin/settings/messages" />
      <p className="mt-6 text-sm text-stone">
        The messages staff send from an order page with one tap. WhatsApp opens with the words filled in for that customer; read them, then press send.
        {templates.savedAt ? ` Last saved ${savedAtFormat.format(templates.savedAt)}.` : ""}
      </p>
      <div className="mt-6">
        <TemplatesForm key={templates.version} templates={templates.value} version={templates.version} notice={sp.saved ? "Saved. Order pages use the new words now." : undefined} />
      </div>
    </div>
  );
}
