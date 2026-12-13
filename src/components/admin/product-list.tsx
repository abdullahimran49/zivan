"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type FormEvent } from "react";
import { bulkAction, quickEditAction, type QuickEditResult } from "@/app/admin/(dashboard)/products/actions";
import { BULK_ACTIONS, bulkActionLabels, MARKDOWN, type BulkAction } from "@/lib/admin/bulk-edit";
import { LOW_STOCK } from "@/lib/catalog-types";
import { formatPKR } from "@/lib/money";
import { buttonClass } from "./button-class";
import { Notice } from "./form";
import { PhotoThumb } from "./photo-thumb";

export type ListVariant = { id: string; label: string; priceMinor: number; compareAtMinor: number | null; stock: number };
export type ListRow = {
  id: string;
  name: string;
  meta: string;
  status: "DRAFT" | "LIVE" | "SCHEDULED" | "ARCHIVED";
  updatedAt: string;
  fixedPrice: boolean;
  photo: { key: string; alt: string } | null;
  variants: ListVariant[];
};

const statusLabel = { DRAFT: "Draft", LIVE: "Live", SCHEDULED: "Scheduled", ARCHIVED: "Archived" } as const;
const rupees = (paisa: number) => (paisa % 100 === 0 ? String(paisa / 100) : (paisa / 100).toFixed(2));

/**
 * The products list: tick pieces for a bulk action, or open a piece's quick edit for price and
 * stock. Uploaders quick-edit drafts only; bulk actions are for Owners and Managers.
 */
export function ProductList({ rows, canPublish, canCollect, collections }: { rows: ListRow[]; canPublish: boolean; canCollect: boolean; collections: { id: string; name: string }[] }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const bulk = canPublish || canCollect;
  // Ticks for pieces no longer on this page (after a filter or a page change) do not count.
  const ticked = selected.filter((id) => rows.some((r) => r.id === id));
  const all = rows.length > 0 && ticked.length === rows.length;
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <>
      {bulk && rows.length > 0 && (
        <label className="mt-3 inline-flex min-h-11 cursor-pointer items-center gap-3 text-sm">
          <input type="checkbox" className="h-5 w-5 accent-ink" checked={all} onChange={() => setSelected(all ? [] : rows.map((r) => r.id))} />
          Select all on this page
        </label>
      )}
      {rows.length > 0 && (
        <ul className="mt-3 divide-y divide-line border-y border-line bg-paper">
          {rows.map((p) => {
            const stock = p.variants.reduce((n, v) => n + v.stock, 0);
            const low = p.variants.some((v) => v.stock <= LOW_STOCK);
            const prices = p.variants.map((v) => v.priceMinor);
            const from = prices.length ? Math.min(...prices) : 0;
            const marked = p.variants.some((v) => v.compareAtMinor && v.compareAtMinor > v.priceMinor);
            const editable = p.variants.length > 0 && (p.status === "DRAFT" || canPublish);
            const editing = open === p.id;
            return (
              <li key={p.id}>
                <div className={`grid items-center gap-x-4 gap-y-2 px-4 py-3 ${bulk ? "grid-cols-[auto_56px_1fr]" : "grid-cols-[56px_1fr]"} md:grid-cols-[auto_56px_2fr_1fr_1fr_auto_auto] ${editing ? "bg-ivory" : ""}`}>
                  {bulk ? (
                    <input type="checkbox" aria-label={`Select ${p.name}`} className="h-5 w-5 accent-ink" checked={ticked.includes(p.id)} onChange={() => toggle(p.id)} />
                  ) : (
                    <span className="hidden md:block" />
                  )}
                  <PhotoThumb photo={p.photo} />
                  <span className="min-w-0">
                    <Link href={`/admin/products/${p.id}`} className="block truncate text-ink underline-offset-4 hover:underline">{p.name}</Link>
                    <span className="block text-xs text-stone">
                      {p.meta}
                      <span className="md:hidden"> · {formatPKR(from)} · {stock === 0 ? "Sold out" : `${stock} in stock`}</span>
                    </span>
                  </span>
                  <span className="hidden text-sm md:block">
                    {new Set(prices).size > 1 ? `from ${formatPKR(from)}` : formatPKR(from)}
                    {marked && <span className="block text-xs text-stone">Marked down</span>}
                  </span>
                  <span className={`hidden text-sm md:block ${stock === 0 || low ? "text-alert" : ""}`}>{stock === 0 ? "Sold out" : `${stock} in stock`}</span>
                  {/* Phones: one line under the name. Wider: two cells of the row. */}
                  <span className={`flex items-center justify-between gap-3 ${bulk ? "col-start-3" : "col-start-2"} md:contents`}>
                    <StatusBadge status={p.status} />
                    {editable ? (
                      <button
                        type="button"
                        aria-expanded={editing}
                        aria-controls={`quick-${p.id}`}
                        onClick={() => setOpen(editing ? null : p.id)}
                        className="label min-h-11 px-1 text-ink underline-offset-4 hover:underline"
                      >
                        {editing ? "Close" : "Price & stock"}
                        <span className="sr-only"> of {p.name}</span>
                      </button>
                    ) : (
                      <span className="hidden md:block" />
                    )}
                  </span>
                </div>
                {editing && (
                  <div id={`quick-${p.id}`} className="border-t border-line bg-ivory px-4 py-4">
                    <QuickEdit row={p} onDone={() => setOpen(null)} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {bulk && <BulkBar ids={ticked} canPublish={canPublish} canCollect={canCollect} collections={collections} onDone={() => setSelected([])} />}
    </>
  );
}

function QuickEdit({ row, onDone }: { row: ListRow; onDone: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<QuickEditResult>({});
  const id = useId();
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(async () => {
      const r = await quickEditAction(data);
      setResult(r);
      if (r.saved) {
        router.refresh();
        onDone();
      }
    });
  };
  const err = (key: string) => result.fields?.[key];
  return (
    <form onSubmit={onSubmit} aria-label={`Price and stock of ${row.name}`} className="space-y-4">
      <input type="hidden" name="id" value={row.id} />
      <input type="hidden" name="updatedAt" value={row.updatedAt} />
      {!row.fixedPrice && <p className="text-sm text-stone">Priced by the silver rate: change the weight or making charge in the full editor.</p>}
      <div className="grid gap-4">
        {row.variants.map((v) => (
          <fieldset key={v.id} className="grid gap-3 sm:grid-cols-[1fr_10rem_8rem] sm:items-start">
            <legend className="sr-only">{v.label}</legend>
            <span aria-hidden className="text-sm sm:pt-3">{v.label}</span>
            <input type="hidden" name="variantId" value={v.id} />
            <input type="hidden" name={`stockWas:${v.id}`} value={v.stock} />
            {row.fixedPrice ? (
              <Box id={`${id}-p-${v.id}`} label={`Price (Rs) of ${v.label}`} name={`price:${v.id}`} defaultValue={rupees(v.priceMinor)} inputMode="decimal" error={err(`${v.id}.price`)} />
            ) : (
              <span className="text-sm sm:pt-3">{formatPKR(v.priceMinor)}</span>
            )}
            <Box id={`${id}-s-${v.id}`} label={`Stock of ${v.label}`} name={`stock:${v.id}`} defaultValue={String(v.stock)} inputMode="numeric" error={err(`${v.id}.stock`)} />
          </fieldset>
        ))}
      </div>
      {result.error && <Notice tone="error">{result.error}</Notice>}
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={pending} className={buttonClass("solid")}>{pending ? "Saving…" : "Save"}</button>
        <button type="button" onClick={onDone} className={buttonClass("outline")}>Cancel</button>
      </div>
    </form>
  );
}

function Box({ id, label, error, ...input }: { id: string; label: string; error?: string; name: string; defaultValue: string; inputMode: "decimal" | "numeric" }) {
  return (
    <span className="block">
      <label htmlFor={id} className="mb-1 block text-xs text-stone">{label}</label>
      <input
        id={id}
        {...input}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-e` : undefined}
        className={`min-h-11 w-full border bg-paper px-3 text-base focus:border-ink focus:outline-none ${error ? "border-alert" : "border-line"}`}
      />
      {error && <span id={`${id}-e`} className="mt-1 block text-xs text-alert">{error}</span>}
    </span>
  );
}

function BulkBar({ ids, canPublish, canCollect, collections, onDone }: { ids: string[]; canPublish: boolean; canCollect: boolean; collections: { id: string; name: string }[]; onDone: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [action, setAction] = useState<BulkAction | "">("");
  const [result, setResult] = useState<{ error?: string; done?: string }>({});
  const actions = BULK_ACTIONS.filter((a) => (a === "addToCollection" ? canCollect && collections.length > 0 : canPublish));
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    for (const id of ids) data.append("ids", id);
    startTransition(async () => {
      const r = await bulkAction(data);
      setResult(r);
      if (r.done) {
        onDone();
        setAction("");
        router.refresh();
      }
    });
  };
  const message = (result.done || result.error) && (
    <div className="mt-3">{result.error ? <Notice tone="error">{result.error}</Notice> : <Notice tone="success">{result.done}</Notice>}</div>
  );
  if (ids.length === 0) return message || null;
  return (
    <>
      {message}
      <form
        onSubmit={onSubmit}
        aria-label="Change the pieces ticked"
        className="sticky bottom-0 z-10 mt-4 flex flex-wrap items-end gap-3 border border-ink bg-paper px-4 py-3"
      >
        <p className="w-full text-sm sm:w-auto sm:self-center" aria-live="polite">
          <strong className="font-medium">{ids.length}</strong> {ids.length === 1 ? "piece" : "pieces"} ticked
        </p>
        <span className="grow">
          <label htmlFor="bulk-action" className="mb-1 block text-xs text-stone">Action</label>
          <select
            id="bulk-action"
            name="action"
            required
            value={action}
            onChange={(e) => setAction(e.target.value as BulkAction)}
            className="min-h-11 w-full border border-line bg-paper px-3 text-base focus:border-ink focus:outline-none"
          >
            <option value="" disabled>Choose…</option>
            {actions.map((a) => (
              <option key={a} value={a}>{bulkActionLabels[a]}</option>
            ))}
          </select>
        </span>
        {action === "markdown" && (
          <span className="w-28">
            <label htmlFor="bulk-percent" className="mb-1 block text-xs text-stone">Percent off</label>
            <input id="bulk-percent" name="percent" required inputMode="numeric" pattern="\d{1,2}" min={MARKDOWN.min} max={MARKDOWN.max} placeholder="20" className="min-h-11 w-full border border-line bg-paper px-3 text-base focus:border-ink focus:outline-none" />
          </span>
        )}
        {action === "addToCollection" && (
          <span className="grow">
            <label htmlFor="bulk-collection" className="mb-1 block text-xs text-stone">Collection</label>
            <select id="bulk-collection" name="collectionId" required defaultValue="" className="min-h-11 w-full border border-line bg-paper px-3 text-base focus:border-ink focus:outline-none">
              <option value="" disabled>Choose…</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </span>
        )}
        <button type="submit" disabled={pending || !action} className={buttonClass("solid")}>{pending ? "Working…" : "Apply"}</button>
        <button type="button" onClick={onDone} className={buttonClass("outline")}>Clear</button>
      </form>
    </>
  );
}

function StatusBadge({ status }: { status: keyof typeof statusLabel }) {
  const style = status === "LIVE" ? "border-ink text-ink" : status === "ARCHIVED" ? "border-line text-stone" : "border-stone text-stone";
  return <span className={`label border px-2 py-1 text-[10px] ${style}`}>{statusLabel[status]}</span>;
}
