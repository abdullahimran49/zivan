import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { BlocksPage } from "@/components/content/blocks-view";
import { JournalPostView } from "@/components/content/journal-post";
import { PreviewPublish } from "@/components/admin/preview-publish";
import { readPageDraft } from "@/lib/admin/pages";
import { getPlaceholderValues } from "@/lib/page-content";
import { can } from "@/lib/staff/roles";
import { getStaff } from "@/lib/staff/session";

export const metadata: Metadata = {
  title: "Page preview",
  robots: { index: false, follow: false },
};

/** A page or journal post's saved draft, drawn as the shop will show it. Staff with content.edit only. */
export default function PagePreviewPage({ params }: PageProps<"/preview/page/[slug]">) {
  return (
    <Suspense fallback={<p className="mx-auto max-w-[1440px] px-4 py-16 text-sm text-stone md:px-10">Loading the preview…</p>}>
      <Preview params={params} />
    </Suspense>
  );
}

async function Preview({ params }: Pick<PageProps<"/preview/page/[slug]">, "params">) {
  const staff = await getStaff();
  if (!staff) redirect("/admin/sign-in");
  if (!staff.twoFactorEnabled) redirect("/admin/security");
  if (!can(staff.role, "content.edit")) return <Message>Only Owners and Managers can preview pages.</Message>;
  const { slug } = await params;
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return <Message>There is no such page.</Message>;
  const [draft, values] = await Promise.all([readPageDraft(slug), getPlaceholderValues()]);
  if (!draft) return <Message slug={slug}>There is no draft to preview. Save your changes in the editor first.</Message>;
  return (
    <>
      <div role="region" aria-label="Preview" className="sticky top-0 z-40 border-b border-line bg-paper">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 md:px-10">
          <p className="text-sm text-ink">
            <strong className="font-medium">Preview.</strong> Shoppers still see the published version.
          </p>
          <div className="flex flex-wrap items-start gap-3">
            <PreviewPublish version={draft.version} slug={slug} />
            <Link href={`/admin/pages/${slug}`} className="label inline-flex min-h-11 items-center border border-ink px-5 text-ink hover:bg-ink hover:text-paper">
              Back to the editor
            </Link>
          </div>
        </div>
      </div>
      {draft.isJournal ? <JournalPostView post={draft.content} values={values} publishedAt={draft.publishedAt} /> : <BlocksPage content={draft.content} values={values} />}
    </>
  );
}

function Message({ children, slug }: { children: ReactNode; slug?: string }) {
  return (
    <div className="mx-auto max-w-xl px-4 py-20 text-center">
      <p className="text-ink">{children}</p>
      <Link href={slug ? `/admin/pages/${slug}` : "/admin/pages"} className="mt-6 inline-block text-sm underline underline-offset-4">Go to the editor</Link>
    </div>
  );
}
