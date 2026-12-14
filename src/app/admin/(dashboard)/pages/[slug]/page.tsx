import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Notice } from "@/components/admin/form";
import { PageEditor, PageSteps } from "@/components/admin/page-editor";
import { getPageForEdit } from "@/lib/admin/pages";
import { pageShopPath } from "@/lib/content/default-pages";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Edit page" };

const when = new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" });
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const done: Record<string, string> = {
  publish: "Published. Shoppers see the new version now.",
  discard: "Draft discarded. The page is unchanged.",
  unpublish: "Taken off the shop.",
};

export default async function EditPagePage({ params, searchParams }: PageProps<"/admin/pages/[slug]">) {
  await requireStaff("content.edit");
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) notFound();
  const page = await getPageForEdit(slug);
  if (!page) notFound();

  const shopPath = pageShopPath(slug);
  const notice = sp.created ? "Post created. Write it, then save and preview." : sp.saved && page.draftSavedAt ? "Draft saved. Shoppers do not see it until you publish." : done[one(sp.done)];
  const status =
    page.kind === "journal"
      ? page.isPublished
        ? `On the shop since ${when.format(page.publishedAt!)}.`
        : page.publishedAt
          ? "Taken off the shop. Publish to show it again."
          : "Not published yet."
      : page.isPublished
        ? `Your version is live, published ${when.format(page.publishedAt!)}.`
        : "The shop shows the built-in text. Publish to show your version.";

  return (
    <div className="max-w-3xl">
      <Link href="/admin/pages" className="text-sm text-stone underline underline-offset-4 hover:text-ink">All pages</Link>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h1 className="font-display text-3xl">{page.editing.title}</h1>
        {(page.kind === "page" || page.isPublished) && (
          <Link href={shopPath} prefetch={false} className="text-sm underline underline-offset-4">View on the shop</Link>
        )}
      </div>
      <p className="mt-1 break-all text-sm text-stone">{shopPath}</p>

      <section aria-labelledby="status" className="mt-8 border border-line bg-paper p-5 sm:p-6">
        <h2 id="status" className="sr-only">Status</h2>
        <p className="text-sm text-ink">{status}</p>
        {page.draftSavedAt && (
          <p className="mt-2 text-sm text-ink">
            <strong className="font-medium">Unpublished draft</strong>, saved {when.format(page.draftSavedAt)}. The form below shows the draft.
          </p>
        )}
        {page.unreadableDraft && <div className="mt-3"><Notice tone="error">The saved draft could not be read. Discard it and make your changes again.</Notice></div>}
        <div className="mt-4">
          <PageSteps slug={slug} kind={page.kind} version={page.version} hasDraft={Boolean(page.draftSavedAt)} isPublished={page.isPublished} previewHref={`/preview/page/${slug}`} />
        </div>
      </section>

      <div className="mt-10">
        <PageEditor key={page.version} slug={slug} kind={page.kind} content={page.editing} version={page.version} notice={notice} />
      </div>
    </div>
  );
}
