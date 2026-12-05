"use client";

import Link from "next/link";
import { useActionState, useState, useTransition, type FormEvent } from "react";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import {
  deleteCollectionAction,
  moveCollectionAction,
  piecesAction,
  saveCollectionAction,
  type CollectionFormState,
  type PiecesState,
} from "@/app/admin/(dashboard)/collections/actions";
import { buttonClass, Checkbox, Notice, SelectField, SubmitButton, TextArea, TextField } from "./form";
import { PhotoThumb } from "./photo-thumb";

type Line = "SILVER" | "FASHION";
type Category = { slug: string; name: string; line: Line };
export type EditableCollection = {
  id: string;
  name: string;
  slug: string;
  description: string;
  kind: "MANUAL" | "RULE";
  line: Line | null;
  isFeatured: boolean;
  updatedAt: string;
  rule: { line?: Line; categorySlug?: string; min: string; max: string; inStockOnly?: boolean } | null;
};

const lineOptions = [
  { value: "", label: "Both lines" },
  { value: "SILVER", label: "Silver" },
  { value: "FASHION", label: "Fashion" },
];

/** Name, address, words, and how the collection picks its pieces. */
export function CollectionEditor({
  collection,
  categories,
  lockedSlug,
  handPickedOnly,
  notice,
}: {
  collection?: EditableCollection;
  categories: Category[];
  lockedSlug?: string | null;
  handPickedOnly?: boolean;
  notice?: string;
}) {
  const [state, action, pending] = useActionState<CollectionFormState, FormData>(saveCollectionAction, {});
  const [, startTransition] = useTransition();
  const [kind, setKind] = useState(collection?.kind ?? "MANUAL");
  const [ruleLine, setRuleLine] = useState<string>(collection?.rule?.line ?? "");
  const f = state.fields ?? {};
  const rule = collection?.rule;
  const ruleCategories = categories.filter((c) => !ruleLine || c.line === ruleLine);
  // Category names are shared by both lines; list each name once when the rule covers both.
  const categoryOptions = [{ value: "", label: "Any category" }, ...[...new Map(ruleCategories.map((c) => [c.slug, c.name])).entries()].map(([value, label]) => ({ value, label }))];

  return (
    // Submitted by hand, not with action=, so React does not reset what was typed when a save is refused.
    <form
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="space-y-6"
      noValidate
      aria-busy={pending}
    >
      {state.error && <Notice tone="error">{state.error}</Notice>}
      {!state.error && (state.saved ?? notice) && <Notice tone="success">{state.saved ?? notice}</Notice>}
      {collection && <input type="hidden" name="id" value={collection.id} />}
      {collection && <input type="hidden" name="updatedAt" value={collection.updatedAt} />}

      <TextField label="Name" name="name" defaultValue={collection?.name} error={f.name} required maxLength={80} autoComplete="off" />
      {lockedSlug ? (
        <div>
          <input type="hidden" name="slug" value={lockedSlug} />
          <p className="mb-1.5 text-sm text-ink">Web address</p>
          <p className="text-sm text-stone">/collections/{lockedSlug} (the shop&apos;s own pages use this address, so it stays)</p>
        </div>
      ) : (
        <TextField
          label="Web address"
          name="slug"
          defaultValue={collection?.slug}
          error={f.slug}
          maxLength={60}
          autoComplete="off"
          hint={collection ? "Changing it breaks links people have saved or shared." : "Leave blank to make one from the name."}
        />
      )}
      <TextArea label="Description" name="description" defaultValue={collection?.description} error={f.description} maxLength={400} rows={3} hint="One or two sentences shown at the top of the collection's page." />

      <fieldset>
        <legend className="mb-2 text-sm text-ink">How it picks pieces</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <Choice name="kind" value="MANUAL" checked={kind === "MANUAL"} onChange={() => setKind("MANUAL")} title="Hand-picked" text="You choose the pieces and their order." />
          <Choice
            name="kind"
            value="RULE"
            checked={kind === "RULE"}
            onChange={() => setKind("RULE")}
            disabled={handPickedOnly}
            title="By rule"
            text={handPickedOnly ? "Not for this collection: badges are read from its hand-picked list." : "Live pieces that match, kept up to date by itself."}
          />
        </div>
      </fieldset>

      {kind === "RULE" && (
        <fieldset className="space-y-4 border border-line p-4" aria-describedby={f.rule ? "rule-error" : undefined}>
          <legend className="px-1 text-sm text-ink">Rule</legend>
          {f.rule && <p id="rule-error" className="text-sm text-alert">{f.rule}</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField label="Line" name="ruleLine" value={ruleLine} onChange={(e) => setRuleLine(e.target.value)} options={[{ value: "", label: "Any line" }, ...lineOptions.slice(1)]} />
            <SelectField label="Category" name="ruleCategory" defaultValue={rule?.categorySlug ?? ""} key={ruleLine} options={categoryOptions} />
            <TextField label="From (Rs)" name="ruleMin" inputMode="decimal" defaultValue={rule?.min} error={f.ruleMin} hint="Leave blank for no lowest price." />
            <TextField label="Under (Rs)" name="ruleMax" inputMode="decimal" defaultValue={rule?.max} error={f.ruleMax} hint="Pieces priced below this. Blank for no limit." />
          </div>
          <Checkbox label="Only pieces in stock" name="ruleInStock" defaultChecked={rule?.inStockOnly} />
        </fieldset>
      )}

      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm text-ink">Shop menu</legend>
        <Checkbox label="Feature in the shop menu" name="isFeatured" defaultChecked={collection?.isFeatured} hint="Shown under Collections when the menu opens. Empty collections are left out." />
        <SelectField label="Show under" name="line" defaultValue={collection?.line ?? ""} options={lineOptions} hint="Both lines: shows under each line it has pieces from." />
      </fieldset>

      <button type="submit" disabled={pending} className={buttonClass("solid")}>
        {pending ? "Saving…" : collection ? "Save changes" : "Create collection"}
      </button>
    </form>
  );
}

function Choice({ name, value, checked, onChange, title, text, disabled }: { name: string; value: string; checked: boolean; onChange: () => void; title: string; text: string; disabled?: boolean }) {
  return (
    <label className={`flex min-h-11 gap-3 border p-3 ${checked ? "border-ink" : "border-line"} ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}>
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} disabled={disabled} className="mt-0.5 h-5 w-5 shrink-0 accent-ink" />
      <span>
        <span className="block text-sm text-ink">{title}</span>
        <span className="block text-xs text-stone">{text}</span>
      </span>
    </label>
  );
}

export type PieceRow = { id: string; name: string; detail: string; live: boolean; photo?: { key: string; alt: string } | null };

/** The pieces of a hand-picked collection, in order, with move and remove. */
export function PieceList({ collectionId, pieces }: { collectionId: string; pieces: PieceRow[] }) {
  const [state, action] = useActionState<PiecesState, FormData>(piecesAction, {});
  return (
    <form action={action}>
      <input type="hidden" name="id" value={collectionId} />
      <div className="min-h-6" aria-live="polite">
        {state.error && <Notice tone="error">{state.error}</Notice>}
        {state.done && <p className="text-sm text-stone">{state.done}</p>}
      </div>
      {pieces.length === 0 ? (
        <p className="mt-2 border border-dashed border-line px-4 py-8 text-center text-sm text-stone">No pieces yet. Find pieces below to add them.</p>
      ) : (
        <ol className="mt-2 divide-y divide-line border-y border-line bg-paper">
          {pieces.map((p, i) => (
            <li key={p.id} className="grid grid-cols-[48px_1fr_auto] items-center gap-3 py-2 pl-2 pr-1 sm:grid-cols-[auto_48px_1fr_auto]">
              <span className="hidden w-6 text-right text-xs text-stone sm:block">{i + 1}</span>
              <PhotoThumb photo={p.photo} size={48} />
              <span className="min-w-0">
                <Link href={`/admin/products/${p.id}`} className="line-clamp-2 text-sm text-ink underline-offset-4 hover:underline">{p.name}</Link>
                <span className="block text-xs text-stone">
                  {p.detail}
                  {!p.live && <span className="text-alert"> · Not live, so not shown</span>}
                </span>
              </span>
              <span className="flex">
                <IconButton op={`up:${p.id}`} label={`Move ${p.name} up`} disabled={i === 0}><ArrowUp className="h-4 w-4" strokeWidth={1.5} aria-hidden /></IconButton>
                <IconButton op={`down:${p.id}`} label={`Move ${p.name} down`} disabled={i === pieces.length - 1}><ArrowDown className="h-4 w-4" strokeWidth={1.5} aria-hidden /></IconButton>
                <IconButton op={`remove:${p.id}`} label={`Remove ${p.name} from this collection`}><X className="h-4 w-4" strokeWidth={1.5} aria-hidden /></IconButton>
              </span>
            </li>
          ))}
        </ol>
      )}
    </form>
  );
}

function IconButton({ op, label, disabled, children }: { op: string; label: string; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button type="submit" name="op" value={op} aria-label={label} title={label} disabled={disabled} className="flex h-11 w-11 items-center justify-center text-ink hover:bg-ivory disabled:text-mist disabled:hover:bg-transparent">
      {children}
    </button>
  );
}

/** Search results with a tick box each, added in one go. */
export function AddPieces({ collectionId, results, query }: { collectionId: string; results: PieceRow[]; query: string }) {
  const [state, action] = useActionState<PiecesState, FormData>(piecesAction, {});
  if (!query) return null;
  return (
    <form action={action} className="mt-4">
      <input type="hidden" name="id" value={collectionId} />
      <div aria-live="polite">
        {state.error && <Notice tone="error">{state.error}</Notice>}
        {state.done && <Notice tone="success">{state.done}</Notice>}
      </div>
      {results.length === 0 ? (
        <p className="mt-2 text-sm text-stone">No pieces to add match &ldquo;{query}&rdquo;. Pieces already in the collection and archived pieces are not listed.</p>
      ) : (
        <fieldset>
          <legend className="sr-only">Pieces matching {query}</legend>
          <ul className="mt-2 divide-y divide-line border-y border-line bg-paper">
            {results.map((p) => (
              <li key={p.id}>
                <label className="grid cursor-pointer grid-cols-[auto_48px_1fr] items-center gap-3 px-2 py-2 hover:bg-ivory">
                  <input type="checkbox" name="productId" value={p.id} className="h-5 w-5 accent-ink" />
                  <PhotoThumb photo={p.photo} size={48} />
                  <span className="min-w-0">
                    <span className="line-clamp-2 text-sm text-ink">{p.name}</span>
                    <span className="block text-xs text-stone">{p.detail}{!p.live && " · Draft"}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <SubmitButton pendingLabel="Adding…" name="op" value="add" className="mt-4">Add ticked pieces</SubmitButton>
        </fieldset>
      )}
    </form>
  );
}

export function DeleteCollection({ collectionId, name }: { collectionId: string; name: string }) {
  const [state, action] = useActionState<PiecesState, FormData>(deleteCollectionAction, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={collectionId} />
      {state.error && <Notice tone="error">{state.error}</Notice>}
      <Checkbox label={`Yes, delete "${name}"`} name="confirm" value="delete" hint="The pieces stay in the shop; only this collection and its page go." />
      <SubmitButton pendingLabel="Deleting…" variant="danger">Delete collection</SubmitButton>
    </form>
  );
}

export type CollectionListRow = { id: string; name: string; slug: string; summary: string; menu: string | null; use: string | null };

/** All collections in menu order, each with a step up and down. */
export function CollectionList({ rows }: { rows: CollectionListRow[] }) {
  const [state, action] = useActionState<PiecesState, FormData>(moveCollectionAction, {});
  return (
    <form action={action}>
      <div className="min-h-6" aria-live="polite">
        {state.error && <Notice tone="error">{state.error}</Notice>}
        {state.done && <p className="text-sm text-stone">{state.done}</p>}
      </div>
      <ol className="mt-2 divide-y divide-line border-y border-line bg-paper">
        {rows.map((c, i) => (
          <li key={c.id} className="grid grid-cols-[1fr_auto] items-center gap-3 py-3 pl-4 pr-1">
            <span className="min-w-0">
              <Link href={`/admin/collections/${c.id}`} className="text-ink underline-offset-4 hover:underline">{c.name}</Link>
              <span className="block text-xs text-stone">{c.summary}</span>
              {(c.menu || c.use) && (
                <span className="mt-1 flex flex-wrap gap-2">
                  {c.menu && <span className="label border border-ink px-2 py-0.5 text-[10px] text-ink">Menu: {c.menu}</span>}
                  {c.use && <span className="text-xs text-stone">Used by: {c.use}</span>}
                </span>
              )}
            </span>
            <span className="flex">
              <IconButton op={`up:${c.id}`} label={`Move ${c.name} up`} disabled={i === 0}><ArrowUp className="h-4 w-4" strokeWidth={1.5} aria-hidden /></IconButton>
              <IconButton op={`down:${c.id}`} label={`Move ${c.name} down`} disabled={i === rows.length - 1}><ArrowDown className="h-4 w-4" strokeWidth={1.5} aria-hidden /></IconButton>
            </span>
          </li>
        ))}
      </ol>
    </form>
  );
}

