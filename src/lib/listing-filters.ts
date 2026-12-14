/**
 * Listing filters, sort and "Load more" (plan v2: category, price, material, plating, colour, stone,
 * size, in stock). Pure, so the listing, the address bar and the tests agree. Everything lives in the
 * address (?category=rings&metal=brass&price=5000&show=48), so a filtered view can be shared and Back
 * returns to the same pieces. Values from the address are only ever matched against the options the
 * listing really has; anything else is dropped.
 *
 * Rules: options within one filter widen the list (Rings or Earrings); different filters narrow it
 * (Rings and Brass). Each option's count is what the list would show if it were picked, given the
 * other filters.
 */
import { categories, lines, type CatalogProduct, type Line } from "./catalog-types";
import { rupees } from "./money";

export const SORTS = [
  { value: "featured", label: "Featured" },
  { value: "new", label: "Newest" },
  { value: "price-asc", label: "Price, low to high" },
  { value: "price-desc", label: "Price, high to low" },
] as const;
export type Sort = (typeof SORTS)[number]["value"];

/** Price bands. The values are the menu's `?price=` links, so they must not change. */
export const PRICES = [
  { value: "any", label: "Any price", max: Infinity },
  { value: "3000", label: "Under Rs 3,000", max: rupees(3000) },
  { value: "5000", label: "Under Rs 5,000", max: rupees(5000) },
  { value: "10000", label: "Under Rs 10,000", max: rupees(10000) },
] as const;
export type Price = (typeof PRICES)[number]["value"];

/** Pieces shown at first and added by each "Load more". */
export const PAGE_SIZE = 24;
/** Most pieces one address can ask to show at once. */
const MAX_SHOW = PAGE_SIZE * 20;
/** Most values one filter takes from the address. */
const MAX_PICKS = 20;

export const FACETS = [
  { key: "line", label: "Line" },
  { key: "category", label: "Category" },
  { key: "metal", label: "Material" },
  { key: "plating", label: "Plating" },
  { key: "stone", label: "Stone" },
  { key: "colour", label: "Colour" },
  { key: "size", label: "Size" },
] as const;
export type FacetKey = (typeof FACETS)[number]["key"];

/** The fields a product needs for filtering (a subset of CatalogProduct). */
export type FilterableProduct = Pick<CatalogProduct, "line" | "category" | "priceMinor" | "stock" | "newness" | "variants" | "facets">;

export type ListingState = {
  sort: Sort;
  price: Price;
  inStock: boolean;
  nickelFree: boolean;
  picks: Record<FacetKey, string[]>;
  show: number;
};

export const emptyPicks = (): Record<FacetKey, string[]> => ({ line: [], category: [], metal: [], plating: [], stone: [], colour: [], size: [] });
export const DEFAULT_STATE: ListingState = { sort: "featured", price: "any", inStock: false, nickelFree: false, picks: emptyPicks(), show: PAGE_SIZE };

/** An option's address value: "18k gold" -> "18k-gold". */
export function optionId(label: string) {
  return label
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

const lineLabel = (line: Line) => lines[line].short;
const categoryLabel = (slug: string) => categories.find((c) => c.slug === slug)?.name ?? slug.charAt(0).toUpperCase() + slug.slice(1);

/** A product's values for one filter, as display labels. Sizes count only when they can be bought, if "in stock" is on. */
function valuesOf(p: FilterableProduct, key: FacetKey, inStock: boolean): string[] {
  switch (key) {
    case "line":
      return [lineLabel(p.line)];
    case "category":
      return [categoryLabel(p.category)];
    case "metal":
      return p.facets.metal ? [p.facets.metal] : [];
    case "plating":
      return p.facets.plating ? [p.facets.plating] : [];
    case "stone":
      return p.facets.stone ? [p.facets.stone] : [];
    case "colour":
      return p.facets.colours;
    case "size":
      return p.variants.filter((v) => v.label && (!inStock || v.stock > 0)).map((v) => v.label!);
  }
}

const priceMax = (price: Price) => PRICES.find((p) => p.value === price)!.max;

/** Whether a product passes every filter (all but `except`, when counting that filter's options). */
export function matches(p: FilterableProduct, state: ListingState, except?: FacetKey) {
  if (p.priceMinor >= priceMax(state.price)) return false;
  if (state.inStock && p.stock <= 0) return false;
  if (state.nickelFree && !p.facets.nickelFree) return false;
  for (const { key } of FACETS) {
    if (key === except || state.picks[key].length === 0) continue;
    const ids = new Set(valuesOf(p, key, state.inStock).map(optionId));
    if (!state.picks[key].some((id) => ids.has(id))) return false;
  }
  return true;
}

export type FacetOption = { id: string; label: string; count: number; checked: boolean };
export type Facet = { key: FacetKey; label: string; options: FacetOption[] };

const sizeOrder = (a: string, b: string) => {
  const [x, y] = [parseFloat(a), parseFloat(b)];
  if (!Number.isNaN(x) && !Number.isNaN(y) && x !== y) return x - y;
  return a.localeCompare(b, "en", { numeric: true });
};

/**
 * The filters worth showing for these products: those where picking an option would change the list
 * (two or more options, or one that only some pieces have), plus any with an option picked so it can
 * be cleared. A category page has no category filter; Silver, all 925, has no material filter. Options keep a fixed order
 * (taxonomy for lines and categories, sizes by number, the rest alphabetically).
 */
export function facetsFor(products: FilterableProduct[], state: ListingState): Facet[] {
  return FACETS.flatMap(({ key, label }) => {
    const labels = new Map<string, string>();
    for (const p of products) for (const v of valuesOf(p, key, false)) if (!labels.has(optionId(v))) labels.set(optionId(v), v);
    labels.delete("");
    const picked = state.picks[key];
    const narrows = labels.size >= 2 || (labels.size === 1 && products.some((p) => valuesOf(p, key, false).length === 0));
    if (!narrows && picked.length === 0) return [];

    const others = products.filter((p) => matches(p, state, key));
    const options = [...labels].map(([id, text]) => ({
      id,
      label: text,
      count: others.filter((p) => valuesOf(p, key, state.inStock).some((v) => optionId(v) === id)).length,
      checked: picked.includes(id),
    }));
    if (key === "line") options.sort((a, b) => Object.values(lines).findIndex((l) => l.short === a.label) - Object.values(lines).findIndex((l) => l.short === b.label));
    else if (key === "category") options.sort((a, b) => categories.findIndex((c) => c.name === a.label) - categories.findIndex((c) => c.name === b.label));
    else if (key === "size") options.sort((a, b) => sizeOrder(a.label, b.label));
    else options.sort((a, b) => a.label.localeCompare(b.label, "en"));
    return [{ key, label, options }];
  });
}

/** Whether any product here is nickel-free and any is not (otherwise the switch filters nothing). */
export const offersNickelFree = (products: FilterableProduct[], state: ListingState) =>
  state.nickelFree || (products.some((p) => p.facets.nickelFree) && products.some((p) => !p.facets.nickelFree));

/** The products to list, filtered and sorted. Featured keeps the shop's order, in-stock pieces first. */
export function applyListing<T extends FilterableProduct>(products: T[], state: ListingState): T[] {
  const list = products.filter((p) => matches(p, state));
  if (state.sort === "new") return [...list].sort((a, b) => b.newness - a.newness);
  if (state.sort === "price-asc") return [...list].sort((a, b) => a.priceMinor - b.priceMinor);
  if (state.sort === "price-desc") return [...list].sort((a, b) => b.priceMinor - a.priceMinor);
  return [...list].sort((a, b) => Number(b.stock > 0) - Number(a.stock > 0));
}

/** How many filters are on (each picked option counts once), for "Filter and sort (3)". */
export const activeCount = (state: ListingState) =>
  (state.price !== "any" ? 1 : 0) + (state.inStock ? 1 : 0) + (state.nickelFree ? 1 : 0) + Object.values(state.picks).reduce((n, ids) => n + ids.length, 0);

/** The same state with every filter cleared (sort and page size kept). */
export const cleared = (state: ListingState): ListingState => ({ ...state, price: "any", inStock: false, nickelFree: false, picks: emptyPicks(), show: PAGE_SIZE });

const ID = /^[a-z0-9-]{1,40}$/;

/**
 * Reads the address. Only options these products really have are kept, sizes of "Load more" are
 * whole pages within the cap, and anything unknown falls back to the default.
 */
export function parseListingState(search: string | URLSearchParams, products: FilterableProduct[]): ListingState {
  const params = typeof search === "string" ? new URLSearchParams(search) : search;
  const one = (k: string) => params.get(k) ?? "";
  const sort = SORTS.some((s) => s.value === one("sort")) ? (one("sort") as Sort) : "featured";
  const price = PRICES.some((p) => p.value === one("price")) ? (one("price") as Price) : "any";
  const inStock = one("stock") === "1";
  const nickelFree = one("nickel") === "1";
  const picks = emptyPicks();
  for (const { key } of FACETS) {
    const known = new Set(products.flatMap((p) => valuesOf(p, key, false).map(optionId)));
    const wanted = one(key).split(",").filter((id) => ID.test(id) && known.has(id));
    picks[key] = [...new Set(wanted)].slice(0, MAX_PICKS);
  }
  const asked = Number(one("show"));
  const show = Number.isInteger(asked) && asked > PAGE_SIZE ? Math.min(MAX_SHOW, Math.ceil(asked / PAGE_SIZE) * PAGE_SIZE) : PAGE_SIZE;
  return { sort, price, inStock, nickelFree, picks, show };
}

/** The address query for a state, leaving out defaults ("" when nothing is set). Stable order, for sharing. */
export function listingQuery(state: ListingState) {
  const params = new URLSearchParams();
  for (const { key } of FACETS) if (state.picks[key].length) params.set(key, state.picks[key].join(","));
  if (state.price !== "any") params.set("price", state.price);
  if (state.inStock) params.set("stock", "1");
  if (state.nickelFree) params.set("nickel", "1");
  if (state.sort !== "featured") params.set("sort", state.sort);
  if (state.show > PAGE_SIZE) params.set("show", String(state.show));
  const query = params.toString().replaceAll("%2C", ",");
  return query ? `?${query}` : "";
}

/** Turns one option on or off; any change to the filters starts again from the first page. */
export function togglePick(state: ListingState, key: FacetKey, id: string): ListingState {
  const current = state.picks[key];
  const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
  return { ...state, picks: { ...state.picks, [key]: next }, show: PAGE_SIZE };
}
