import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass } from "@/components/admin/button-class";
import { Notice } from "@/components/admin/form";
import { listPagesForAdmin, type PageStatus } from "@/lib/admin/pages";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Pages" };

const when = new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeZone: "Asia/Karachi" });
const statusText: Record<PageStatus, string> = { "built-in": "Built-in text", published: "Published", hidden: "Not on the shop" };

export default async function PagesPage({ searchParams }: PageProps<"/admin/pages">) {
  await requireStaff("content.edit");
  const [{ pages, posts }, sp] = await Promise.all([listPagesForAdmin(), searchParams]);
  return (
    <div className="max-w-4xl">
      <h1 className="font-display text-3xl">Pages</h1>
      <p className="mt-2 text-sm text-stone">Edit the shop&apos;s information pages and write journal posts. Changes are saved as drafts and go live when you publish them.</p>
      {sp.deleted && <div className="mt-6"><Notice tone="success">Post deleted.</Notice></div>}

      <section aria-labelledby="shop-pages" className="mt-10">
        <h2 id="shop-pages" className="label mb-4 text-stone">Shop pages</h2>
        <ul className="divide-y divide-line border-y border-line bg-paper">
          {pages.map((p) => (
            <Row key={p.slug} href={`/admin/pages/${p.slug}`} title={p.title} detail={`/${p.slug} · ${statusText[p.status]}`} draft={p.hasDraft} />
          ))}
        </ul>
        <p className="mt-3 text-xs text-stone">The size guide and contact page are built into the shop: the ring sizer and contact details update themselves.</p>
      </section>

      <section aria-labelledby="journal" className="mt-12">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 id="journal" className="label text-stone">Journal</h2>
          <Link href="/admin/pages/new" className={buttonClass("solid")}>New post</Link>
        </div>
        {posts.length === 0 ? (
          <p className="text-sm text-stone">No posts yet. The journal page tells shoppers stories are on their way.</p>
        ) : (
          <ul className="divide-y divide-line border-y border-line bg-paper">
            {posts.map((p) => (
              <Row
                key={p.slug}
                href={`/admin/pages/${p.slug}`}
                title={p.title}
                detail={`/journal/${p.slug} · ${statusText[p.status]}${p.publishedAt ? ` · ${when.format(p.publishedAt)}` : ""}`}
                draft={p.hasDraft}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Row({ href, title, detail, draft }: { href: string; title: string; detail: string; draft: boolean }) {
  return (
    <li>
      <Link href={href} className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 hover:bg-ivory">
        <span>
          <span className="block text-ink">{title}</span>
          <span className="block break-all text-xs text-stone">{detail}</span>
        </span>
        {draft && <span className="label border border-ink px-2 py-1 text-[0.6rem] text-ink">Unpublished draft</span>}
      </Link>
    </li>
  );
}
