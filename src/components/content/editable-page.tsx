import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BlocksPage } from "@/components/content/blocks-view";
import { fillPlaceholders, plainText } from "@/lib/content/blocks";
import { getContentPage, getPlaceholderValues } from "@/lib/page-content";

/** Title and description of an editable content page, as published. */
export async function contentPageMetadata(slug: string): Promise<Metadata> {
  const [content, values] = await Promise.all([getContentPage(slug), getPlaceholderValues()]);
  if (!content) return {};
  return {
    title: content.title,
    description: plainText(fillPlaceholders(content.description || content.intro, values)) || undefined,
    alternates: { canonical: `/${slug}` },
  };
}

/** An editable content page (about, shipping...): the published version, or its built-in text. */
export async function EditableContentPage({ slug }: { slug: string }) {
  const [content, values] = await Promise.all([getContentPage(slug), getPlaceholderValues()]);
  if (!content) notFound();
  return <BlocksPage content={content} values={values} />;
}
