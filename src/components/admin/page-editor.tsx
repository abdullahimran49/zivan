"use client";

import Link from "next/link";
import { useActionState, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { pageStepAction, savePageAction, uploadPagePhotoAction, type PageFormState, type PageStepState } from "@/app/admin/(dashboard)/pages/actions";
import { PAGE_LIMITS, PLACEHOLDERS, type Block, type BlockType, type PageContent } from "@/lib/content/blocks";
import { buttonClass, Checkbox, Notice, SubmitButton, TextArea, TextField } from "./form";
import { PhotoUpload, type UploadedPhoto } from "./photo-upload";

/** A block while it is edited. Lists keep their items as lines of text; photos may still be missing. */
type Editing =
  | { id: number; type: "heading" | "paragraph" | "note"; text: string }
  | { id: number; type: "list"; ordered: boolean; lines: string }
  | { id: number; type: "question"; question: string; answer: string }
  | { id: number; type: "image"; photo: (UploadedPhoto & { alt: string }) | null; caption: string };

const NAMES: Record<BlockType, string> = { heading: "Heading", paragraph: "Paragraph", list: "List", question: "Question and answer", note: "Small print", image: "Photo" };

let nextId = 1;
const toEditing = (b: Block): Editing => {
  const id = nextId++;
  if (b.type === "list") return { id, type: "list", ordered: b.ordered, lines: b.items.join("\n") };
  if (b.type === "question") return { id, type: "question", question: b.question, answer: b.answer };
  if (b.type === "image") return { id, type: "image", photo: b.photo, caption: b.caption };
  return { id, type: b.type, text: b.text };
};
const blank = (type: BlockType): Editing => {
  const id = nextId++;
  if (type === "list") return { id, type, ordered: false, lines: "" };
  if (type === "question") return { id, type, question: "", answer: "" };
  if (type === "image") return { id, type, photo: null, caption: "" };
  return { id, type, text: "" };
};
/** What the server receives: the blocks as the rules describe them (it checks everything again). */
const toJson = (blocks: Editing[]) =>
  JSON.stringify(
    blocks.map((b) => {
      if (b.type === "list") return { type: "list", ordered: b.ordered, items: b.lines.split("\n") };
      if (b.type === "question") return { type: "question", question: b.question, answer: b.answer };
      if (b.type === "image") return { type: "image", photo: b.photo, caption: b.caption };
      return { type: b.type, text: b.text };
    }),
  );

/**
 * The page and journal editor: title, introduction, and a list of blocks to add, fill in, move and
 * remove. Saving makes a draft; the shop keeps showing the published page until the draft is
 * previewed and published. Submitted by hand so a refused save keeps everything typed.
 */
export function PageEditor({ slug, kind, content, version, notice }: { slug: string; kind: "page" | "journal"; content: PageContent; version: string; notice?: string }) {
  const [state, action, pending] = useActionState<PageFormState, FormData>(savePageAction, {});
  const [, startTransition] = useTransition();
  const [blocks, setBlocks] = useState<Editing[]>(() => content.blocks.map(toEditing));
  const [cover, setCover] = useState<UploadedPhoto | null>(content.cover);
  const [focusId, setFocusId] = useState<number | null>(null);
  const f = state.fields ?? {};

  const update = (id: number, change: Partial<Editing>) => setBlocks((all) => all.map((b) => (b.id === id ? ({ ...b, ...change } as Editing) : b)));
  const move = (index: number, by: -1 | 1) =>
    setBlocks((all) => {
      const to = index + by;
      if (to < 0 || to >= all.length) return all;
      const next = [...all];
      [next[index], next[to]] = [next[to], next[index]];
      return next;
    });
  const remove = (id: number) => setBlocks((all) => all.filter((b) => b.id !== id));
  const add = (type: BlockType) => {
    const block = blank(type);
    setBlocks((all) => [...all, block]);
    setFocusId(block.id);
  };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
    data.set("blocks", toJson(blocks));
    startTransition(() => action(data));
  }

  return (
    <form onSubmit={submit} className="space-y-10" noValidate aria-busy={pending}>
      <div aria-live="polite">
        {state.error && <Notice tone="error">{state.error}</Notice>}
        {!state.error && notice && <Notice tone="success">{notice}</Notice>}
      </div>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="version" value={version} />

      <fieldset className="space-y-4">
        <legend className="font-display text-2xl">{kind === "journal" ? "Post" : "Page"}</legend>
        <TextField label="Title" name="title" defaultValue={content.title} error={f.title} maxLength={PAGE_LIMITS.title} autoComplete="off" required />
        <TextArea label="Introduction" name="intro" defaultValue={content.intro} error={f.intro} maxLength={PAGE_LIMITS.intro} rows={2} hint="One or two sentences under the title. Optional." />
        <TextField
          label="Search description"
          name="description"
          defaultValue={content.description}
          error={f.description}
          maxLength={PAGE_LIMITS.description}
          autoComplete="off"
          hint="Shown by Google and in WhatsApp link previews. Leave empty to use the introduction."
        />
        {kind === "journal" && (
          <div className="space-y-3">
            <p className="text-sm text-ink">Cover photo</p>
            {cover && (
              <>
                <input type="hidden" name="coverKey" value={cover.key} />
                <input type="hidden" name="coverWidth" value={cover.width} />
                <input type="hidden" name="coverHeight" value={cover.height} />
              </>
            )}
            <PhotoUpload
              photo={cover}
              onChange={setCover}
              upload={uploadPagePhotoAction}
              previewAlt="The cover photo"
              error={f.coverKey}
              emptyHint="Shown on the journal page and at the top of the post. Landscape works best."
              labels={{ upload: "Upload cover photo", replace: "Replace cover photo", remove: "Remove cover photo" }}
            />
            {cover && (
              <TextField
                key={cover.key}
                label="Cover photo description"
                name="coverAlt"
                defaultValue={content.cover?.key === cover.key ? content.cover.alt : ""}
                error={f.coverAlt}
                maxLength={PAGE_LIMITS.alt}
                autoComplete="off"
                required
              />
            )}
          </div>
        )}
      </fieldset>

      <section aria-labelledby="blocks-heading" className="space-y-4">
        <h2 id="blocks-heading" className="font-display text-2xl">Text</h2>
        <FormattingHelp />
        {f.blocks && <p role="alert" className="text-sm text-alert">{f.blocks}</p>}
        {blocks.length === 0 && <p className="text-sm text-stone">No blocks yet. Add the first one below.</p>}
        <ol className="space-y-4">
          {blocks.map((block, index) => (
            <BlockEditor
              key={block.id}
              block={block}
              index={index}
              last={index === blocks.length - 1}
              error={f[`block-${index}`]}
              autoFocus={block.id === focusId}
              onChange={(change) => update(block.id, change)}
              onMove={(by) => move(index, by)}
              onRemove={() => remove(block.id)}
            />
          ))}
        </ol>
        <div className="border border-dashed border-line p-4">
          <p className="mb-3 text-sm text-ink">Add a block</p>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(NAMES) as BlockType[]).map((type) => (
              <button key={type} type="button" onClick={() => add(type)} disabled={blocks.length >= PAGE_LIMITS.blocks} className={buttonClass("outline", "px-4")}>
                {NAMES[type]}
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="flex flex-wrap gap-3 border-t border-line pt-6">
        <button type="submit" disabled={pending} className={buttonClass("solid")}>
          {pending ? "Saving…" : "Save draft"}
        </button>
        <button type="submit" name="then" value="preview" disabled={pending} className={buttonClass("outline")}>
          Save and preview
        </button>
      </div>
    </form>
  );
}

function BlockEditor({
  block,
  index,
  last,
  error,
  autoFocus,
  onChange,
  onMove,
  onRemove,
}: {
  block: Editing;
  index: number;
  last: boolean;
  error?: string;
  autoFocus: boolean;
  onChange: (change: Partial<Editing>) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const n = index + 1;
  const name = `Block ${n}`;
  const headingId = `block-${block.id}-heading`;
  return (
    <li aria-labelledby={headingId} className={`border bg-paper p-4 ${error ? "border-alert" : "border-line"}`}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p id={headingId} className="label text-stone">
          {n}. {NAMES[block.type]}
        </p>
        <div className="flex gap-1">
          <IconButton label={`Move block ${n} up`} disabled={index === 0} onClick={() => onMove(-1)}>
            <ArrowUp className="h-4 w-4" aria-hidden />
          </IconButton>
          <IconButton label={`Move block ${n} down`} disabled={last} onClick={() => onMove(1)}>
            <ArrowDown className="h-4 w-4" aria-hidden />
          </IconButton>
          <IconButton label={`Remove block ${n}`} onClick={onRemove}>
            <Trash2 className="h-4 w-4" aria-hidden />
          </IconButton>
        </div>
      </div>
      {error && <p role="alert" className="mb-3 text-sm text-alert">{error}</p>}

      {(block.type === "heading" || block.type === "note") && (
        <TextField label={`${name}: ${block.type === "heading" ? "heading" : "small print"}`} value={block.text} onChange={(e) => onChange({ text: e.target.value })} maxLength={block.type === "heading" ? PAGE_LIMITS.heading : PAGE_LIMITS.item} autoComplete="off" autoFocus={autoFocus} />
      )}
      {block.type === "paragraph" && (
        <TextArea label={`${name}: paragraph`} value={block.text} onChange={(e) => onChange({ text: e.target.value })} maxLength={PAGE_LIMITS.text} rows={4} autoFocus={autoFocus} />
      )}
      {block.type === "list" && (
        <div className="space-y-2">
          <TextArea label={`${name}: list items, one per line`} value={block.lines} onChange={(e) => onChange({ lines: e.target.value })} rows={5} autoFocus={autoFocus} />
          <Checkbox label="Numbered list" checked={block.ordered} onChange={(e) => onChange({ ordered: e.target.checked })} />
        </div>
      )}
      {block.type === "question" && (
        <div className="space-y-3">
          <TextField label={`${name}: question`} value={block.question} onChange={(e) => onChange({ question: e.target.value })} maxLength={PAGE_LIMITS.question} autoComplete="off" autoFocus={autoFocus} />
          <TextArea label={`${name}: answer`} value={block.answer} onChange={(e) => onChange({ answer: e.target.value })} maxLength={PAGE_LIMITS.answer} rows={3} />
        </div>
      )}
      {block.type === "image" && (
        <div className="space-y-3">
          <PhotoUpload
            photo={block.photo}
            onChange={(photo) => onChange({ photo: photo ? { ...photo, alt: block.photo?.key === photo.key ? block.photo.alt : "" } : null })}
            upload={uploadPagePhotoAction}
            previewAlt={`Photo in block ${n}`}
            emptyHint="Use a photo at least 1,200 pixels wide."
            labels={{ upload: `Upload photo for block ${n}`, replace: `Replace photo in block ${n}`, remove: `Remove photo from block ${n}` }}
          />
          {block.photo && (
            <TextField
              label={`${name}: photo description`}
              value={block.photo.alt}
              onChange={(e) => onChange({ photo: { ...block.photo!, alt: e.target.value } })}
              maxLength={PAGE_LIMITS.alt}
              autoComplete="off"
              hint="For readers who cannot see the photo."
            />
          )}
          <TextField label={`${name}: caption`} value={block.caption} onChange={(e) => onChange({ caption: e.target.value })} maxLength={PAGE_LIMITS.caption} autoComplete="off" hint="Optional." />
        </div>
      )}
    </li>
  );
}

function IconButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled} className="flex h-11 w-11 items-center justify-center border border-line text-ink hover:border-ink disabled:cursor-not-allowed disabled:text-mist disabled:hover:border-line">
      {children}
    </button>
  );
}

function FormattingHelp() {
  return (
    <details className="border border-line bg-paper p-4 text-sm text-stone">
      <summary className="min-h-11 cursor-pointer content-center text-ink">Formatting and live numbers</summary>
      <ul className="mt-3 space-y-1.5">
        <li><code className="text-ink">**words**</code> makes words bold.</li>
        <li><code className="text-ink">[words](/shipping)</code> links to a page on the shop. Links to other sites start with https://, email with mailto:.</li>
        <li><code className="text-ink">`zv_vid`</code> shows a code or name as typed.</li>
      </ul>
      <p className="mt-3">These fill in the shop&apos;s current numbers, so the page never goes out of date:</p>
      <ul className="mt-2 space-y-1.5">
        {Object.entries(PLACEHOLDERS).map(([key, text]) => (
          <li key={key}>
            <code className="text-ink">{`{${key}}`}</code> {text}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Preview, publish, discard, take off the shop and (journal posts) delete. */
export function PageSteps({ slug, kind, version, hasDraft, isPublished, previewHref }: { slug: string; kind: "page" | "journal"; version: string; hasDraft: boolean; isPublished: boolean; previewHref: string }) {
  const [state, action] = useActionState<PageStepState, FormData>(pageStepAction, {});
  return (
    <div className="space-y-4">
      {state.error && <Notice tone="error">{state.error}</Notice>}
      {hasDraft && (
        <div className="flex flex-wrap items-start gap-3">
          <Link href={previewHref} prefetch={false} className={buttonClass("outline")}>Preview</Link>
          <form action={action}>
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="version" value={version} />
            <SubmitButton pendingLabel="Publishing…" name="op" value="publish">Publish</SubmitButton>
          </form>
          <form action={action}>
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="version" value={version} />
            <SubmitButton pendingLabel="Discarding…" variant="outline" name="op" value="discard">Discard draft</SubmitButton>
          </form>
        </div>
      )}
      {isPublished && (
        <form action={action}>
          <input type="hidden" name="slug" value={slug} />
          <SubmitButton pendingLabel="Working…" variant="outline" name="op" value="unpublish">
            {kind === "journal" ? "Take off the shop" : "Go back to the built-in text"}
          </SubmitButton>
        </form>
      )}
      {kind === "journal" && (
        <form action={action} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-4">
          <input type="hidden" name="slug" value={slug} />
          <Checkbox label="Yes, delete this post and its photos" name="confirm" value="delete" />
          <SubmitButton pendingLabel="Deleting…" variant="danger" name="op" value="delete">Delete post</SubmitButton>
        </form>
      )}
    </div>
  );
}
