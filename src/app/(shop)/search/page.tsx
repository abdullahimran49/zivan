import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Search } from "lucide-react";
import { ProductCard } from "@/components/product/product-card";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { getPopularSearches, searchProducts } from "@/lib/catalog";
import { categories, lines } from "@/lib/catalog-types";
import { cleanQuery, normalise } from "@/lib/search";

export const metadata: Metadata = {
  title: "Search",
  description: "Search ZIVAN silver and fashion jewelry.",
  // Result pages are endless variations of the listings, so they stay out of search engines.
  robots: { index: false, follow: true },
};

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <div className="pb-20 md:pb-28">
      <Suspense fallback={<SearchHero query="" />}>
        <SearchResults searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function SearchResults({ searchParams }: Pick<PageProps<"/search">, "searchParams">) {
  const { q } = await searchParams;
  const query = cleanQuery(Array.isArray(q) ? q[0] : q);
  const [popular, found] = await Promise.all([getPopularSearches(), normalise(query) ? searchProducts(normalise(query)) : null]);

  return (
    <>
      <SearchHero query={query} />
      <div className="mx-auto max-w-[1440px] px-4 pt-8 md:px-10 md:pt-12">
        {!found ? (
          <Suggestions title="Popular searches" popular={popular} />
        ) : found.total === 0 ? (
          <div className="bg-ivory px-6 py-14 text-center md:py-20">
            <p className="font-display text-2xl text-ink md:text-3xl">
              No pieces match <span className="break-words">“{query}”</span>
            </p>
            <p className="mx-auto mt-2 max-w-md text-sm text-stone">Check the spelling, try a shorter word such as “ring” or “jhumka”, or browse a line below.</p>
            <div className="mt-8">
              <Suggestions title="Try one of these" popular={popular} centered />
            </div>
          </div>
        ) : (
          <>
            <p className="text-sm text-stone">
              {found.total} {found.total === 1 ? "piece" : "pieces"} for <span className="break-words text-ink">“{query}”</span>
              {found.total > found.products.length && <>, showing the first {found.products.length}</>}
            </p>
            {found.corrections.length > 0 && (
              <p className="mt-1 text-sm text-stone">
                Showing results for <span className="text-ink">{found.corrections.map((c) => c.read).join(", ")}</span>
              </p>
            )}
            <h2 className="sr-only">Results</h2>
            <ul className="mt-6 grid grid-cols-2 gap-x-3 gap-y-10 md:mt-8 md:grid-cols-3 md:gap-x-6 md:gap-y-14 lg:grid-cols-4">
              {found.products.map((p) => (
                <li key={p.slug}>
                  <ProductCard product={p} />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}

function SearchHero({ query }: { query: string }) {
  return (
    <div className="border-b border-line bg-ivory">
      <div className="mx-auto max-w-[1440px] px-4 pb-8 pt-6 md:px-10 md:pb-12 md:pt-8">
        <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Search" }]} />
        <h1 className="mt-8 font-display text-4xl font-light text-ink md:mt-12 md:text-6xl">Search</h1>
        <form action="/search" role="search" className="mt-6 flex max-w-2xl border-b border-ink focus-within:border-gold">
          <label htmlFor="search-page-q" className="sr-only">
            Search the shop
          </label>
          <input
            id="search-page-q"
            name="q"
            type="search"
            defaultValue={query}
            maxLength={80}
            autoComplete="off"
            enterKeyHint="search"
            placeholder="Rings, jhumka, silver chain…"
            className="min-h-12 w-full min-w-0 bg-transparent text-base text-ink placeholder:text-stone focus:outline-none"
          />
          <button type="submit" className="flex h-12 w-12 shrink-0 items-center justify-center text-ink" aria-label="Search">
            <Search className="h-5 w-5" strokeWidth={1.25} aria-hidden />
          </button>
        </form>
      </div>
    </div>
  );
}

function Suggestions({ title, popular, centered = false }: { title: string; popular: string[]; centered?: boolean }) {
  return (
    <div className={centered ? "flex flex-col items-center" : ""}>
      {popular.length > 0 && (
        <>
          <h2 className="label text-stone">{title}</h2>
          <ul className={`mt-4 flex flex-wrap gap-2 ${centered ? "justify-center" : ""}`}>
            {popular.map((p) => (
              <li key={p}>
                <Link href={`/search?q=${encodeURIComponent(p)}`} className="inline-flex min-h-11 items-center rounded-full border border-line bg-paper px-5 text-sm text-ink transition-colors hover:border-ink">
                  {p}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      <h2 className="label mt-10 text-stone">Browse</h2>
      <ul className={`mt-4 grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-4 ${centered ? "text-left" : ""}`}>
        {(["silver", "fashion"] as const).flatMap((line) =>
          categories.slice(0, 4).map((c) => (
            <li key={`${line}-${c.slug}`}>
              <Link href={`${lines[line].href}/${c.slug}`} className="inline-flex min-h-11 items-center text-sm text-ink underline decoration-line underline-offset-4 hover:decoration-ink">
                {lines[line].short} {c.name.toLowerCase()}
              </Link>
            </li>
          )),
        )}
      </ul>
    </div>
  );
}
