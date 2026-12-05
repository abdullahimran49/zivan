import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { JournalPostView } from "@/components/content/journal-post";
import { fillPlaceholders, plainText } from "@/lib/content/blocks";
import { photoUrl } from "@/lib/media/url";
import { getJournalPost, getPlaceholderValues } from "@/lib/page-content";

export async function generateMetadata({ params }: PageProps<"/journal/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const [post, values] = await Promise.all([getJournalPost(slug), getPlaceholderValues()]);
  if (!post) return {};
  const description = plainText(fillPlaceholders(post.description || post.intro, values)) || undefined;
  return {
    title: post.title,
    description,
    alternates: { canonical: `/journal/${slug}` },
    openGraph: { type: "article", title: post.title, description, publishedTime: post.publishedAt.toISOString(), images: post.cover ? [photoUrl(post.cover.key, 1600)] : undefined },
  };
}

// No generateStaticParams: with Cache Components it must return at least one post, and the journal
// can be empty. Posts are read from the cache (tag "pages") when asked for, inside Suspense.
export default function JournalPostPage({ params }: PageProps<"/journal/[slug]">) {
  return (
    <Suspense fallback={<div className="mx-auto min-h-[60vh] max-w-3xl px-4 py-16" aria-busy />}>
      <Post params={params} />
    </Suspense>
  );
}

async function Post({ params }: Pick<PageProps<"/journal/[slug]">, "params">) {
  const { slug } = await params;
  const [post, values] = await Promise.all([getJournalPost(slug), getPlaceholderValues()]);
  if (!post) notFound();
  return <JournalPostView post={post} values={values} publishedAt={post.publishedAt} />;
}
