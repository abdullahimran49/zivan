import type { Metadata } from "next";
import Link from "next/link";
import { DraftActions, HomeEditor } from "@/components/admin/home-editor";
import { Notice } from "@/components/admin/form";
import { getHomeForEdit } from "@/lib/admin/homepage";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Home page" };

const when = new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" });

export default async function HomepageEditorPage({ searchParams }: PageProps<"/admin/homepage">) {
  await requireStaff("content.edit");
  const [home, sp] = await Promise.all([getHomeForEdit(), searchParams]);
  const notice = sp.published
    ? "Published. Shoppers see the new home page now."
    : sp.discarded
      ? "Draft discarded. The home page is unchanged."
      : sp.saved && home.draftSavedAt
        ? "Draft saved. Shoppers do not see it until you publish."
        : undefined;

  return (
    <div className="max-w-3xl">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h1 className="font-display text-3xl">Home page</h1>
        <Link href="/" prefetch={false} className="text-sm underline underline-offset-4">View the shop</Link>
      </div>
      <p className="mt-2 text-sm text-stone">
        Change the announcement bar, the hero and the featured rows. Save a draft, preview it, then publish.
      </p>

      <section aria-labelledby="status" className="mt-8 border border-line bg-paper p-5 sm:p-6">
        <h2 id="status" className="sr-only">Status</h2>
        <p className="text-sm text-ink">
          {home.publishedAt
            ? `Live version published ${when.format(home.publishedAt)}${home.lastPublishedBy ? ` by ${home.lastPublishedBy}` : ""}.`
            : "The shop shows the home page as it was built. Nothing has been published from here yet."}
        </p>
        {home.draftSavedAt ? (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-ink">
              <strong className="font-medium">Unpublished draft</strong>, saved {when.format(home.draftSavedAt)}. The form below shows the draft.
            </p>
            {!home.draft && <Notice tone="error">The saved draft could not be read. Discard it and make your changes again.</Notice>}
            <DraftActions version={home.version} />
          </div>
        ) : (
          <p className="mt-2 text-sm text-stone">No draft. The form below shows the live home page; saving makes a draft.</p>
        )}
      </section>

      <div className="mt-10">
        {/* A new version (saved, published, discarded) starts the form afresh from what is stored. */}
        <HomeEditor key={home.version} content={home.editing} version={home.version} collections={home.collections} notice={notice} />
      </div>
    </div>
  );
}
