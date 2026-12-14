"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { saveProductAction, type ProductFormState } from "@/app/admin/(dashboard)/products/actions";
import { MAX_VARIANTS, gramsValue, rupeesValue } from "@/lib/admin/product-input";
import { formatPkDateTime, pkDateTimeInput } from "@/lib/admin/schedule";
import { formatPKR } from "@/lib/money";
import { Checkbox, Notice, SelectField, TextArea, TextField, buttonClass } from "./form";

export type EditorProduct = {
  id: string;
  updatedAt: string;
  status: "DRAFT" | "LIVE" | "SCHEDULED" | "ARCHIVED";
  /** ISO time a scheduled piece goes live. */
  publishAt: string | null;
  slug: string;
  name: string;
  line: "SILVER" | "FASHION";
  categoryId: string;
  description: string;
  pricingMode: "FIXED" | "SILVER_RATE";
  makingChargeMinor: number | null;
  metal: string | null;
  purity: string | null;
  plating: string | null;
  stone: string | null;
  nickelFree: boolean;
  dimensions: string | null;
  careNotes: string | null;
  inTheBox: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  variants: {
    id: string;
    sku: string;
    size: string | null;
    colour: string | null;
    priceMinor: number;
    compareAtMinor: number | null;
    costMinor: number | null;
    weightMg: number | null;
    stock: number;
    reserved: number;
  }[];
};

type Row = { key: string; id?: string; sku: string; size: string; colour: string; price: string; compareAt: string; cost: string; weight: string; stock: string; stockWas: number; reserved: number };

let rowSeq = 0;
const blankRow = (): Row => ({ key: `new-${++rowSeq}`, sku: "", size: "", colour: "", price: "", compareAt: "", cost: "", weight: "", stock: "0", stockWas: 0, reserved: 0 });

export function ProductEditor({
  product,
  categories,
  silverRatePerGram,
  canPublish,
  canSeeCost,
  readOnly,
  shopHref,
  notice,
  photoCount = 0,
}: {
  product: EditorProduct | null;
  categories: { id: string; line: "SILVER" | "FASHION"; name: string }[];
  silverRatePerGram: number | null;
  canPublish: boolean;
  canSeeCost: boolean;
  readOnly: boolean;
  shopHref: string | null;
  /** Confirmation from the last save, passed back through the URL after the page reloads. */
  notice?: string;
  /** Photos are managed beside the form; a change makes an earlier photo error out of date. */
  photoCount?: number;
}) {
  const router = useRouter();
  const [state, setState] = useState<ProductFormState>(notice ? { saved: notice } : {});
  const [pending, startTransition] = useTransition();
  const [line, setLine] = useState<"SILVER" | "FASHION">(product?.line ?? "SILVER");
  const [pricing, setPricing] = useState<"FIXED" | "SILVER_RATE">(product?.pricingMode ?? "FIXED");
  const [rows, setRows] = useState<Row[]>(() =>
    product?.variants.length
      ? product.variants.map((v) => ({
          key: v.id,
          id: v.id,
          sku: v.sku,
          size: v.size ?? "",
          colour: v.colour ?? "",
          price: rupeesValue(v.priceMinor),
          compareAt: rupeesValue(v.compareAtMinor),
          cost: rupeesValue(v.costMinor),
          weight: gramsValue(v.weightMg),
          stock: String(v.stock),
          stockWas: v.stock,
          reserved: v.reserved,
        }))
      : [blankRow()],
  );
  const dirty = useRef(false);
  const messageRef = useRef<HTMLDivElement>(null);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  useEffect(() => {
    if (state.error || state.saved) messageRef.current?.focus();
  }, [state]);

  const [photosSeen, setPhotosSeen] = useState(photoCount);
  if (photosSeen !== photoCount) {
    setPhotosSeen(photoCount);
    setState({});
  }

  const err = (name: string) => state.fields?.[name];
  const lineCategories = categories.filter((c) => c.line === line);
  const silver = pricing === "SILVER_RATE";

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const intent = submitter?.value ?? "save";
    if (intent === "archive" && !window.confirm("Archive this piece? It disappears from the shop. You can bring it back later.")) return;
    const data = new FormData(e.currentTarget);
    data.set("intent", intent);
    startTransition(async () => {
      const result = await saveProductAction(data);
      if (result.error) return setState(result);
      // Reload from the database (the page remounts this form), so stock and SKUs show what was saved.
      dirty.current = false;
      router.replace(`/admin/products/${product?.id}?saved=${intent}`, { scroll: false });
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} onChange={() => (dirty.current = true)} noValidate className="space-y-10" aria-describedby={state.error ? "editor-message" : undefined}>
      <div ref={messageRef} tabIndex={-1} className="outline-none" aria-live="polite">
        {state.error && <Notice tone="error" id="editor-message">{state.error}</Notice>}
        {state.saved && !state.error && <Notice tone="success">{state.saved}</Notice>}
        {readOnly && <Notice tone="error">This piece is {product?.status.toLowerCase()}. Only an Owner or Manager can change it.</Notice>}
      </div>

      {product && <input type="hidden" name="id" value={product.id} />}
      {product && <input type="hidden" name="updatedAt" value={product.updatedAt} />}

      <fieldset disabled={readOnly || pending} className="space-y-10">
        <section aria-labelledby="ed-basics" className="space-y-5 border border-line bg-paper p-5 sm:p-6">
          <h2 id="ed-basics" className="font-display text-2xl">The piece</h2>
          <TextField label="Name" name="name" defaultValue={product?.name} required maxLength={120} error={err("name")} />
          <div className="grid gap-5 sm:grid-cols-2">
            <SelectField
              label="Line"
              name="line"
              value={line}
              onChange={(e) => {
                const next = e.target.value as "SILVER" | "FASHION";
                setLine(next);
                if (next === "FASHION") setPricing("FIXED");
              }}
              options={[{ value: "SILVER", label: "Silver Jewelry" }, { value: "FASHION", label: "Fashion Jewelry" }]}
              error={err("line")}
            />
            <SelectField
              key={line}
              label="Category"
              name="categoryId"
              defaultValue={product?.line === line ? product.categoryId : (lineCategories[0]?.id ?? "")}
              options={lineCategories.map((c) => ({ value: c.id, label: c.name }))}
              error={err("categoryId")}
            />
          </div>
          <TextArea
            label="Description"
            name="description"
            defaultValue={product?.description}
            maxLength={4000}
            rows={5}
            hint="What it is, how it feels to wear, and what it goes with. Shown on the product page."
            error={err("description")}
          />
        </section>

        <section aria-labelledby="ed-price" className="space-y-5 border border-line bg-paper p-5 sm:p-6">
          <h2 id="ed-price" className="font-display text-2xl">Price and stock</h2>
          {line === "SILVER" && (
            <SelectField
              label="Pricing"
              name="pricingMode"
              value={pricing}
              onChange={(e) => setPricing(e.target.value as "FIXED" | "SILVER_RATE")}
              options={[{ value: "FIXED", label: "Fixed price, typed by hand" }, { value: "SILVER_RATE", label: "Follows the daily silver rate" }]}
              error={err("pricingMode")}
            />
          )}
          {line === "FASHION" && <input type="hidden" name="pricingMode" value="FIXED" />}
          {silver && (
            <>
              <TextField
                label="Making charge (Rs)"
                name="makingCharge"
                inputMode="decimal"
                defaultValue={rupeesValue(product?.makingChargeMinor)}
                error={err("makingCharge")}
                hint={
                  silverRatePerGram
                    ? `Price = weight × today's rate (${formatPKR(silverRatePerGram)} a gram) + making charge, rounded up to the next Rs 50.`
                    : "No silver rate is set yet. Set it on the Silver rate page first."
                }
              />
            </>
          )}

          <div className="space-y-4">
            {rows.map((row, i) => (
              <VariantRow
                key={row.key}
                row={row}
                index={i}
                count={rows.length}
                silver={silver}
                canSeeCost={canSeeCost}
                err={err}
                onRemove={() => {
                  dirty.current = true;
                  setRows((r) => r.filter((x) => x.key !== row.key));
                }}
              />
            ))}
          </div>
          {err("variants") && <p className="text-sm text-alert">{err("variants")}</p>}
          {rows.length < MAX_VARIANTS && (
            <button
              type="button"
              onClick={() => {
                dirty.current = true;
                setRows((r) => [...r, blankRow()]);
              }}
              className={buttonClass("outline")}
            >
              <Plus className="h-4 w-4" aria-hidden strokeWidth={1.5} /> Add a size or option
            </button>
          )}
        </section>

        <section aria-labelledby="ed-details" className="space-y-5 border border-line bg-paper p-5 sm:p-6">
          <h2 id="ed-details" className="font-display text-2xl">Materials and care</h2>
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField label="Metal" name="metal" defaultValue={product?.metal ?? ""} placeholder={line === "SILVER" ? "e.g. 925 sterling silver" : "e.g. Brass"} error={err("metal")} />
            <TextField label="Purity (optional)" name="purity" defaultValue={product?.purity ?? ""} placeholder="e.g. 925" error={err("purity")} />
            <TextField label="Plating (optional)" name="plating" defaultValue={product?.plating ?? ""} placeholder="e.g. 18k gold" error={err("plating")} />
            <TextField label="Stones (optional)" name="stone" defaultValue={product?.stone ?? ""} placeholder="e.g. Cubic zirconia" error={err("stone")} />
            <TextField label="Size or dimensions (optional)" name="dimensions" defaultValue={product?.dimensions ?? ""} placeholder="e.g. Drop 32 mm" error={err("dimensions")} />
            <TextField label="In the box (optional)" name="inTheBox" defaultValue={product?.inTheBox ?? ""} placeholder="e.g. Pouch, box, care card" error={err("inTheBox")} />
          </div>
          <Checkbox label="Nickel free" name="nickelFree" defaultChecked={product?.nickelFree ?? false} />
          <TextArea label="Care notes (optional)" name="careNotes" defaultValue={product?.careNotes ?? ""} rows={3} maxLength={500} error={err("careNotes")} />
        </section>

        <details className="border border-line bg-paper p-5 sm:p-6">
          <summary className="cursor-pointer font-display text-2xl">Search engines (optional)</summary>
          <div className="mt-5 space-y-5">
            <TextField label="Search page title" name="seoTitle" defaultValue={product?.seoTitle ?? ""} maxLength={70} hint="Up to 70 characters. Leave blank to use the name." error={err("seoTitle")} />
            <TextArea label="Search description" name="seoDescription" defaultValue={product?.seoDescription ?? ""} maxLength={170} rows={2} hint="Up to 170 characters." error={err("seoDescription")} />
          </div>
        </details>

        <div className="sticky bottom-0 -mx-5 flex flex-wrap items-center gap-3 border-t border-line bg-paper px-5 py-4 sm:mx-0 sm:border sm:px-6">
          <button type="submit" value="save" className={buttonClass("solid")}>{pending ? "Saving…" : product ? "Save" : "Save as draft"}</button>
          {canPublish && product && product.status !== "LIVE" && (
            <button type="submit" value="publish" className={buttonClass("outline")}>Save and put live</button>
          )}
          {canPublish && product?.status === "LIVE" && (
            <button type="submit" value="unpublish" className={buttonClass("outline")}>Hide from the shop</button>
          )}
          {shopHref && (
            <a href={shopHref} target="_blank" rel="noopener" className="text-sm text-stone underline underline-offset-4 hover:text-ink sm:ml-auto">
              View on the shop<span className="sr-only"> (opens in a new tab)</span>
            </a>
          )}
        </div>

        {canPublish && product && (product.status === "DRAFT" || product.status === "SCHEDULED") && (
          <div className="border border-line bg-paper p-5 sm:p-6">
            <h2 className="font-display text-2xl">Schedule</h2>
            {product.status === "SCHEDULED" && product.publishAt ? (
              <p className="mt-1 text-sm text-ink">Goes live on its own on {formatPkDateTime(new Date(product.publishAt))} (Pakistan time).</p>
            ) : (
              <p className="mt-1 text-sm text-stone">Choose when this piece should go live. It appears on the shop on its own at that time.</p>
            )}
            <TextField
              label="Go live on (Pakistan time)"
              name="publishAt"
              type="datetime-local"
              defaultValue={product.publishAt ? pkDateTimeInput(new Date(product.publishAt)) : ""}
              error={err("publishAt")}
              className="mt-4 max-w-xs"
            />
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="submit" value="schedule" className={buttonClass("outline")}>
                {product.status === "SCHEDULED" ? "Change the time" : "Schedule"}
              </button>
              {product.status === "SCHEDULED" && (
                <button type="submit" value="unpublish" className={buttonClass("outline")}>Cancel the schedule</button>
              )}
            </div>
          </div>
        )}

        {canPublish && product && product.status !== "ARCHIVED" && (
          <div className="border border-line bg-paper p-5 sm:p-6">
            <h2 className="font-display text-2xl">Archive</h2>
            <p className="mt-1 text-sm text-stone">Takes the piece off the shop for good. Orders and history are kept, and it can be put live again.</p>
            <button type="submit" value="archive" className={buttonClass("danger", "mt-4")}>Archive this piece</button>
          </div>
        )}
      </fieldset>
    </form>
  );
}

function VariantRow({
  row,
  index,
  count,
  silver,
  canSeeCost,
  err,
  onRemove,
}: {
  row: Row;
  index: number;
  count: number;
  silver: boolean;
  canSeeCost: boolean;
  err: (name: string) => string | undefined;
  onRemove: () => void;
}) {
  const n = (f: string) => `v.${index}.${f}`;
  const e = (f: string) => err(`variants.${index}.${f}`);
  const title = row.size || row.colour || (count > 1 ? `Option ${index + 1}` : "The only option");
  return (
    <fieldset className="border border-line p-4">
      <legend className="px-1 text-sm text-stone">{title}</legend>
      {row.id && <input type="hidden" name={n("id")} value={row.id} />}
      <input type="hidden" name={n("stockWas")} value={row.stockWas} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <TextField label="Size (optional)" name={n("size")} defaultValue={row.size} placeholder="e.g. US 7, 18 inch" error={e("size")} />
        <TextField label="Colour (optional)" name={n("colour")} defaultValue={row.colour} placeholder="e.g. Gold" error={e("colour")} />
        <TextField label="SKU" name={n("sku")} defaultValue={row.sku} hint={row.id ? undefined : "Blank: numbered for you"} error={e("sku")} autoCapitalize="characters" />
        <TextField
          label="Stock"
          name={n("stock")}
          type="number"
          inputMode="numeric"
          min={0}
          max={9999}
          defaultValue={row.stock}
          error={e("stock")}
          hint={row.reserved > 0 ? `${row.reserved} held in shoppers' checkouts now` : undefined}
        />
        {silver ? (
          <TextField label="Weight (grams)" name={n("weight")} inputMode="decimal" defaultValue={row.weight} error={e("weight")} />
        ) : (
          <>
            <TextField label="Price (Rs)" name={n("price")} inputMode="decimal" defaultValue={row.price} error={e("price")} />
            <TextField label="Weight in grams (optional)" name={n("weight")} inputMode="decimal" defaultValue={row.weight} error={e("weight")} />
          </>
        )}
        <TextField label="Was (Rs, optional)" name={n("compareAt")} inputMode="decimal" defaultValue={row.compareAt} hint="Shows the piece on sale" error={e("compareAt")} />
        {canSeeCost && <TextField label="Cost (Rs, private)" name={n("cost")} inputMode="decimal" defaultValue={row.cost} error={e("cost")} />}
      </div>
      {silver && row.price && <p className="mt-3 text-xs text-stone">Current price: Rs {row.price}</p>}
      {count > 1 && (
        <button type="button" onClick={onRemove} className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm text-stone hover:text-alert">
          <Trash2 className="h-4 w-4" aria-hidden strokeWidth={1.5} /> Remove {title}
        </button>
      )}
    </fieldset>
  );
}
