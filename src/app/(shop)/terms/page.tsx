import { contentPageMetadata, EditableContentPage } from "@/components/content/editable-page";

/** Edited from the dashboard (Pages); shows its built-in text until a version is published. */
export const generateMetadata = () => contentPageMetadata("terms");

export default function TermsPage() {
  return <EditableContentPage slug="terms" />;
}
