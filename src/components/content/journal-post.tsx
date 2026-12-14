import { BlocksView, PagePhotoImage } from "@/components/content/blocks-view";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { ButtonLink } from "@/components/ui/button-link";
import { fillPlaceholders, type PageContent, type PlaceholderValues } from "@/lib/content/blocks";

export const journalDate = new Intl.DateTimeFormat("en-PK", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Karachi" });

/** One journal post: title, date, cover photo and its blocks. Shared by the shop and the staff preview. */
export function JournalPostView({ post, values, publishedAt }: { post: PageContent; values: PlaceholderValues; publishedAt: Date | null }) {
  return (
    <article className="mx-auto max-w-[1440px] px-4 pb-20 pt-6 md:px-10 md:pb-28 md:pt-8">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Journal", href: "/journal" }, { label: post.title }]} />
      <header className="mx-auto max-w-3xl pt-10 text-center md:pt-16">
        <p className="label text-stone">{publishedAt ? <time dateTime={publishedAt.toISOString()}>{journalDate.format(publishedAt)}</time> : "Not published yet"}</p>
        <h1 className="mt-4 text-balance font-display text-4xl font-light text-ink md:text-6xl">{post.title}</h1>
        {post.intro && <p className="mx-auto mt-5 max-w-2xl text-pretty text-sm leading-relaxed text-stone md:text-base">{fillPlaceholders(post.intro, values)}</p>}
      </header>
      {post.cover && (
        <div className="mx-auto mt-10 max-w-[1100px] md:mt-14">
          <PagePhotoImage photo={post.cover} sizes="(min-width: 1100px) 1100px, 100vw" priority className="max-h-[70vh]" />
        </div>
      )}
      <div className="content-prose mx-auto mt-10 max-w-3xl md:mt-14">
        <BlocksView blocks={post.blocks} values={values} />
      </div>
      <div className="mx-auto mt-16 max-w-3xl border-t border-line pt-10 text-center">
        <ButtonLink href="/journal" variant="outline">More from the journal</ButtonLink>
      </div>
    </article>
  );
}
