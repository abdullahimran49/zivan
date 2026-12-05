import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { HomeView } from "@/components/home/home-view";
import { AnnouncementBar } from "@/components/site/announcement-bar";
import { readHomeDraft } from "@/lib/admin/homepage";
import { homeRows } from "@/lib/home-content";
import { can } from "@/lib/staff/roles";
import { getStaff } from "@/lib/staff/session";

export const metadata: Metadata = {
  title: "Home page preview",
  robots: { index: false, follow: false },
};

/** The saved home page draft, drawn exactly as the shop will show it. Staff with content.edit only. */
export default function HomePreviewPage() {
  return (
    <Suspense fallback={<p className="mx-auto max-w-[1440px] px-4 py-16 text-sm text-stone md:px-10">Loading the preview…</p>}>
      <Preview />
    </Suspense>
  );
}

async function Preview() {
  const staff = await getStaff();
  if (!staff) redirect("/admin/sign-in");
  if (!staff.twoFactorEnabled) redirect("/admin/security");
  if (!can(staff.role, "content.edit")) {
    return <Message>Only Owners and Managers can preview the home page.</Message>;
  }
  const draft = await readHomeDraft();
  if (!draft) {
    return <Message>There is no draft to preview. Save your changes in the editor first.</Message>;
  }
  return (
    <>
      <div role="region" aria-label="Preview" className="sticky top-0 z-40 border-b border-line bg-paper">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 md:px-10">
          <p className="text-sm text-ink">
            <strong className="font-medium">Preview.</strong> Shoppers still see the published home page.
          </p>
          <Link href="/admin/homepage" className="label inline-flex min-h-11 items-center bg-ink px-5 text-paper hover:bg-ink-soft">
            Back to the editor
          </Link>
        </div>
      </div>
      <div className="border-b border-line">
        <p className="label mx-auto max-w-[1440px] px-4 pt-3 text-stone md:px-10">Announcement bar</p>
        <div className="mx-auto max-w-[1440px] px-4 pb-3 pt-2 md:px-10">
          {draft.announcement.length ? <AnnouncementBar messages={draft.announcement} /> : <p className="text-sm text-stone">No announcement bar.</p>}
        </div>
      </div>
      <HomeView content={draft} rows={await homeRows(draft)} />
    </>
  );
}

function Message({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-xl px-4 py-20 text-center">
      <p className="text-ink">{children}</p>
      <Link href="/admin/homepage" className="mt-6 inline-block text-sm underline underline-offset-4">Go to the home page editor</Link>
    </div>
  );
}
