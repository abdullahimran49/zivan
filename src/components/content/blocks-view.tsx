import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { ContentPage, Question } from "@/components/content/content-page";
import {
  faqStructuredData,
  fillPlaceholders,
  isAllowedHref,
  isExternalHref,
  parseInline,
  plainText,
  type Block,
  type Inline,
  type PageContent,
  type PagePhoto,
  type PlaceholderValues,
} from "@/lib/content/blocks";
import { photoSrcSet, photoUrl } from "@/lib/media/url";

/**
 * Page blocks as the shop shows them. Text goes through the formatting parser into React elements,
 * never into HTML, so nothing typed in the editor can add markup or scripts. Links are checked again
 * here; one that fails is shown as plain words.
 */
export function BlocksView({ blocks, values }: { blocks: Block[]; values: PlaceholderValues }) {
  const out: ReactNode[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    if (block.type === "question") {
      // Questions that follow each other share one ruled list.
      const run: Extract<Block, { type: "question" }>[] = [];
      while (blocks[i]?.type === "question") run.push(blocks[i++] as Extract<Block, { type: "question" }>);
      i--;
      out.push(
        <div key={i} className="mt-4 border-t border-line">
          {run.map((q, n) => (
            <Question key={n} q={plainText(fillPlaceholders(q.question, values))}>
              <p>
                <Rich text={q.answer} values={values} />
              </p>
            </Question>
          ))}
        </div>,
      );
      continue;
    }
    out.push(<BlockView key={i} block={block} values={values} />);
  }
  return <>{out}</>;
}

function BlockView({ block, values }: { block: Exclude<Block, { type: "question" }>; values: PlaceholderValues }) {
  switch (block.type) {
    case "heading":
      return (
        <h2>
          <Rich text={block.text} values={values} />
        </h2>
      );
    case "paragraph":
      return (
        <p>
          <Rich text={block.text} values={values} />
        </p>
      );
    case "note":
      return (
        <p className="text-xs">
          <Rich text={block.text} values={values} />
        </p>
      );
    case "list": {
      const List = block.ordered ? "ol" : "ul";
      return (
        <List>
          {block.items.map((item, i) => (
            <li key={i}>
              <Rich text={item} values={values} />
            </li>
          ))}
        </List>
      );
    }
    case "image":
      return (
        <figure>
          <PagePhotoImage photo={block.photo} sizes="(min-width: 768px) 768px, 100vw" />
          {block.caption && <figcaption>{block.caption}</figcaption>}
        </figure>
      );
  }
}

/** One of a page's photos (WebP at 480/960/1600 px). */
export function PagePhotoImage({ photo, sizes, className = "", priority = false }: { photo: PagePhoto; sizes: string; className?: string; priority?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP from R2 (see CLAUDE.md)
    <img
      src={photoUrl(photo.key, 960)}
      srcSet={photoSrcSet(photo.key)}
      sizes={sizes}
      alt={photo.alt}
      width={photo.width}
      height={photo.height}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      className={`h-auto w-full bg-ivory object-cover ${className}`}
    />
  );
}

/** Formatted text with the live numbers filled in. */
export function Rich({ text, values }: { text: string; values: PlaceholderValues }) {
  return <Nodes nodes={parseInline(fillPlaceholders(text, values))} />;
}

function Nodes({ nodes }: { nodes: Inline[] }) {
  return (
    <>
      {nodes.map((n, i) => {
        if (n.t === "text") return <Fragment key={i}>{n.v}</Fragment>;
        if (n.t === "code") return <code key={i}>{n.v}</code>;
        if (n.t === "strong")
          return (
            <strong key={i}>
              <Nodes nodes={n.c} />
            </strong>
          );
        if (!isAllowedHref(n.href)) return <Nodes key={i} nodes={n.c} />;
        return isExternalHref(n.href) ? (
          <a key={i} href={n.href} rel="noopener noreferrer nofollow">
            <Nodes nodes={n.c} />
          </a>
        ) : (
          <Link key={i} href={n.href}>
            <Nodes nodes={n.c} />
          </Link>
        );
      })}
    </>
  );
}

/** A content page (about, shipping...) drawn from its blocks, with FAQ answers for search engines. */
export function BlocksPage({ content, values }: { content: PageContent; values: PlaceholderValues }) {
  const faq = faqStructuredData(content.blocks, values);
  return (
    <ContentPage title={content.title} intro={content.intro ? fillPlaceholders(content.intro, values) : undefined}>
      <BlocksView blocks={content.blocks} values={values} />
      {faq && (
        // Built from our own parsed text; "<" is escaped so it can never close the script tag.
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faq).replace(/</g, "\\u003c") }} />
      )}
    </ContentPage>
  );
}
