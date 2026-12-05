import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddPieces, CollectionEditor, DeleteCollection, PieceList, type PieceRow } from "@/components/admin/collection-forms";
import { PhotoThumb } from "@/components/admin/photo-thumb";
import { rupeesValue } from "@/lib/admin/product-input";
import { categoriesForRules, findPiecesToAdd, getCollectionForEdit, ruleOf } from "@/lib/admin/collections";
import { getRuleMatches } from "@/lib/catalog";
import { describeRule, isSystemCollection, mustBeHandPicked, systemUse } from "@/lib/collections";
import { formatPKR } from "@/lib/money";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Edit collection" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const lineName = { SILVER: "Silver", FASHION: "Fashion" } as const;
const PREVIEW = 24;

export default async function EditCollectionPage({ params, searchParams }: PageProps<"/admin/collections/[id]">) {
  await requireStaff("catalog.collections");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[a-z0-9]{10,40}$/.test(id)) notFound();
  const query = one(sp.q).trim().slice(0, 80);
  const [collection, categories, found] = await Promise.all([getCollectionForEdit(id), categoriesForRules(), findPiecesToAdd(id, query)]);
  if (!collection) notFound();

  const rule = ruleOf(collection);
  const categoryName = (slug: string) => categories.find((c) => c.slug === slug)?.name ?? slug;
  const matches = collection.kind === "RULE" && rule ? await getRuleMatches(rule) : [];
  const system = isSystemCollection(collection.slug);
  const use = systemUse(collection.slug);

  const pieces: PieceRow[] = collection.products.map(({ product: p }) => {
    const stock = p.variants.reduce((n, v) => n + Math.max(0, v.stock - v.reserved), 0);
    const price = Math.min(...p.variants.map((v) => v.priceMinor));
    return {
      id: p.id,
      name: p.name,
      detail: `${lineName[p.line]} · ${p.category.name} · ${p.variants.length ? formatPKR(price) : "no price"} · ${stock === 0 ? "sold out" : `${stock} in stock`}`,
      live: p.status === "LIVE",
      photo: p.media[0] ?? null,
    };
  });
  const results: PieceRow[] = found.map((p) => ({ id: p.id, name: p.name, detail: `${lineName[p.line]} · ${p.category.name}`, live: p.status === "LIVE", photo: p.media[0] ?? null }));

  return (
    <>
      <Link href="/admin/collections" className="text-sm text-stone underline underline-offset-4 hover:text-ink">All collections</Link>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h1 className="font-display text-3xl">{collection.name}</h1>
        {/* No prefetch: a prefetch racing an edit could cache the page as it was a moment ago. */}
        <Link href={`/collections/${collection.slug}`} prefetch={false} className="text-sm underline underline-offset-4">View on the shop</Link>
      </div>
      {use && <p className="mt-2 text-sm text-stone">Used by the shop: {use}.</p>}

      <div className="mt-8 grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section aria-labelledby="details">
          <h2 id="details" className="label mb-4 text-stone">Details</h2>
          <CollectionEditor
            key={collection.updatedAt.toISOString()}
            notice={sp.created ? "Collection created." : undefined}
            categories={categories}
            lockedSlug={system ? collection.slug : null}
            handPickedOnly={mustBeHandPicked(collection.slug)}
            collection={{
              id: collection.id,
              name: collection.name,
              slug: collection.slug,
              description: collection.description,
              kind: collection.kind,
              line: collection.line,
              isFeatured: collection.isFeatured,
              updatedAt: collection.updatedAt.toISOString(),
              rule: rule
                ? { line: rule.line, categorySlug: rule.categorySlug, min: rupeesValue(rule.minPriceMinor), max: rupeesValue(rule.maxPriceMinor), inStockOnly: rule.inStockOnly }
                : null,
            }}
          />
        </section>

        <section aria-labelledby="pieces">
          {collection.kind === "MANUAL" ? (
            <>
              <h2 id="pieces" className="label text-stone">Pieces, in the order the shop shows them ({pieces.length})</h2>
              <div className="mt-3">
                <PieceList collectionId={collection.id} pieces={pieces} />
              </div>
              <h3 className="mt-10 text-sm text-ink">Add pieces</h3>
              {/* next/form: the results load without a full reload, so the page stays ready to add from. */}
              <Form action={`/admin/collections/${collection.id}`} scroll={false} role="search" aria-label="Find pieces to add" className="mt-2 flex gap-2">
                <label htmlFor="add-q" className="sr-only">Name or SKU</label>
                <input id="add-q" name="q" type="search" defaultValue={query} placeholder="Name or SKU" maxLength={80} className="min-h-11 flex-1 border border-line bg-paper px-3 text-base focus:border-ink focus:outline-none" />
                <button type="submit" className="label min-h-11 border border-ink px-5 text-ink hover:bg-ink hover:text-paper">Find</button>
              </Form>
              <AddPieces key={query} collectionId={collection.id} results={results} query={query} />
            </>
          ) : (
            <>
              <h2 id="pieces" className="label text-stone">Pieces this rule picks now ({matches.length})</h2>
              <p className="mt-2 text-sm text-stone">{rule ? describeRule(rule, categoryName) : "This rule cannot be read, so the collection shows nothing. Save the rule again to fix it."}</p>
              {rule && matches.length === 0 && <p className="mt-4 border border-dashed border-line px-4 py-8 text-center text-sm text-stone">No live pieces match yet. The page is hidden from the menu until some do.</p>}
              <ul className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-4">
                {matches.slice(0, PREVIEW).map((p) => (
                  <li key={p.id} className="text-xs">
                    <PhotoThumb photo={p.photos?.[0] ? { key: p.photos[0].key, alt: "" } : null} size={96} />
                    <span className="mt-1 block truncate text-ink">{p.name}</span>
                    <span className="text-stone">{formatPKR(p.priceMinor)}</span>
                  </li>
                ))}
              </ul>
              {matches.length > PREVIEW && <p className="mt-3 text-sm text-stone">and {matches.length - PREVIEW} more.</p>}
            </>
          )}
        </section>
      </div>

      {!system && (
        <section aria-labelledby="delete" className="mt-16 max-w-md border-t border-line pt-8">
          <h2 id="delete" className="label mb-4 text-stone">Delete</h2>
          <DeleteCollection collectionId={collection.id} name={collection.name} />
        </section>
      )}
    </>
  );
}
