import type { Metadata } from "next";
import Link from "next/link";
import { Diamond } from "@/components/brand/logo";
import { PagePhotoImage } from "@/components/content/blocks-view";
import { journalDate } from "@/components/content/journal-post";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { ButtonLink } from "@/components/ui/button-link";
import { JewelPlaceholder } from "@/components/ui/jewel-placeholder";
import { fillPlaceholders } from "@/lib/content/blocks";
import { getJournalPosts, getPlaceholderValues } from "@/lib/page-content";

export const metadata: Metadata = {
  title: "Journal",
  description: "Stories, styling and care from ZIVAN.",
  alternates: { canonical: "/journal" },
};

/** Journal posts, newest first. Until the first one is published it says so and points onward. */
export default async function JournalPage() {
  const [posts, values] = await Promise.all([getJournalPosts(), getPlaceholderValues()]);
  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-20 pt-6 md:px-10 md:pb-28 md:pt-8">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Journal" }]} />
      {posts.length === 0 ? (
        <div className="mx-auto max-w-xl py-16 text-center md:py-24">
          <Diamond className="mx-auto w-10" />
          <h1 className="mt-8 font-display text-4xl font-light text-ink md:text-6xl">Journal</h1>
          <p className="mt-4 text-pretty text-sm leading-relaxed text-stone">Our first stories on styling, gifting and caring for silver are on their way. In the meantime, these guides answer the questions we hear most.</p>
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <ButtonLink href="/care">Care guide</ButtonLink>
            <ButtonLink href="/size-guide" variant="outline">Size guide</ButtonLink>
          </div>
        </div>
      ) : (
        <>
          <div className="mx-auto max-w-2xl pb-12 pt-10 text-center md:pb-16 md:pt-14">
            <h1 className="font-display text-4xl font-light text-ink md:text-6xl">Journal</h1>
            <p className="mt-4 text-sm text-stone">Stories, styling and care from ZIVAN.</p>
          </div>
          <ul className="grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {posts.map((p) => (
              <li key={p.slug}>
                <Link href={`/journal/${p.slug}`} className="group block">
                  <div className="overflow-hidden">
                    {p.cover ? (
                      <PagePhotoImage photo={p.cover} sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" className="aspect-[4/3] transition-transform duration-500 group-hover:scale-[1.02]" />
                    ) : (
                      <JewelPlaceholder shape="necklace" line="silver" label={p.title} className="aspect-[4/3]" />
                    )}
                  </div>
                  <p className="label mt-5 text-stone">
                    <time dateTime={p.publishedAt.toISOString()}>{journalDate.format(p.publishedAt)}</time>
                  </p>
                  <h2 className="mt-2 font-display text-2xl text-ink group-hover:underline group-hover:decoration-gold group-hover:underline-offset-4">{p.title}</h2>
                  {p.intro && <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-stone">{fillPlaceholders(p.intro, values)}</p>}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
