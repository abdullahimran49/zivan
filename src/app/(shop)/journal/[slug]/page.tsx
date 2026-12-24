import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { JournalPostView } from "@/components/content/journal-post";
import { fillPlaceholders, plainText } from "@/lib/content/blocks";
import { photoUrl } from "@/lib/media/url";
import { getJournalPost, getJournalPosts, getPlaceholderValues } from "@/lib/page-content";
import { atLeastOne, PLACEHOLDER_SLUG } from "@/lib/static-params";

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

/** Published posts, so the build knows the route's params (a placeholder while the journal is empty). */
export async function generateStaticParams() {
  return atLeastOne((await getJournalPosts()).map((p) => ({ slug: p.slug })), { slug: PLACEHOLDER_SLUG });
}

export default async function JournalPostPage({ params }: PageProps<"/journal/[slug]">) {
  // Looked up from the cache before the Suspense boundary, as on the product and collection pages.
  const { slug } = await params;
  const post = await getJournalPost(slug);
  if (!post) notFound();
  return (
    <Suspense fallback={<div className="mx-auto min-h-[60vh] max-w-3xl px-4 py-16" aria-busy />}>
      <Post post={post} />
    </Suspense>
  );
}

async function Post({ post }: { post: NonNullable<Awaited<ReturnType<typeof getJournalPost>>> }) {
  const values = await getPlaceholderValues();
  return <JournalPostView post={post} values={values} publishedAt={post.publishedAt} />;
}
