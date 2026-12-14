import { contentPageMetadata, EditableContentPage } from "@/components/content/editable-page";

/** Edited from the dashboard (Pages); shows its built-in text until a version is published. */
export const generateMetadata = () => contentPageMetadata("privacy");

export default function PrivacyPage() {
  return <EditableContentPage slug="privacy" />;
}
