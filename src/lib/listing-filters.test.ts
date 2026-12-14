import { describe, expect, it } from "vitest";
import {
  activeCount,
  applyListing,
  cleared,
  DEFAULT_STATE,
  emptyPicks,
  facetsFor,
  listingQuery,
  offersNickelFree,
  optionId,
  PAGE_SIZE,
  parseListingState,
  togglePick,
  type FilterableProduct,
  type ListingState,
} from "./listing-filters";
import { rupees } from "./money";

type P = FilterableProduct & { name: string };

const make = (name: string, over: Partial<P> & { sizes?: [string, number][]; metal?: string; plating?: string; stone?: string; nickelFree?: boolean; colours?: string[] } = {}): P => {
  const { sizes, metal, plating, stone, nickelFree, colours, ...rest } = over;
  return {
    name,
    line: "fashion",
    category: "earrings",
    priceMinor: rupees(2000),
    stock: 5,
    newness: 0,
    variants: sizes ? sizes.map(([label, stock], i) => ({ id: `${name}-${i}`, sku: `${name}-${label}`, label, stock })) : [{ id: name, sku: name, label: null, stock: 5 }],
    facets: { metal: metal ?? null, plating: plating ?? null, stone: stone ?? null, nickelFree: nickelFree ?? false, colours: colours ?? [] },
    ...rest,
  };
};

const products: P[] = [
  make("Halo", { line: "silver", category: "rings", priceMinor: rupees(4950), metal: "925 Sterling Silver", stone: "Zircon", sizes: [["6", 3], ["7", 0], ["10", 2]], newness: 3 }),
  make("Rawan", { line: "silver", category: "bracelets", priceMinor: rupees(11500), metal: "925 Sterling Silver", plating: "Rhodium", stock: 0, newness: 1 }),
  make("Zara", { category: "earrings", priceMinor: rupees(1850), metal: "Brass", plating: "18k gold", nickelFree: true, newness: 5 }),
  make("Mehr", { category: "necklaces", priceMinor: rupees(2450), metal: "Brass", plating: "18k gold", colours: ["Gold", "Rose gold"], newness: 4 }),
  make("Ghungroo", { category: "anklets", priceMinor: rupees(1250), metal: "Oxidised alloy", nickelFree: true, newness: 2 }),
  make("Band", { category: "rings", priceMinor: rupees(1650), metal: "Stainless steel", plating: "Gold", sizes: [["7", 4], ["8", 0]], colours: ["Gold"], newness: 0 }),
];

const names = (list: P[]) => list.map((p) => p.name);
const state = (over: Partial<ListingState> = {}): ListingState => ({ ...DEFAULT_STATE, picks: emptyPicks(), ...over });
const picks = (over: Partial<ListingState["picks"]>) => ({ ...emptyPicks(), ...over });

describe("listing filters", () => {
  it("makes address values from labels", () => {
    expect(optionId("18k gold")).toBe("18k-gold");
    expect(optionId("925 Sterling Silver")).toBe("925-sterling-silver");
    expect(optionId("  Rosé  Gold! ")).toBe("rose-gold");
  });

  it("widens within a filter and narrows across filters", () => {
    expect(names(applyListing(products, state({ picks: picks({ category: ["rings", "earrings"] }) })))).toEqual(["Halo", "Zara", "Band"]);
    expect(names(applyListing(products, state({ picks: picks({ category: ["rings", "earrings"], metal: ["brass"] }) })))).toEqual(["Zara"]);
  });

  it("applies price, stock, nickel-free, plating, stone and colour", () => {
    expect(names(applyListing(products, state({ price: "3000" })))).toEqual(["Zara", "Mehr", "Ghungroo", "Band"]);
    expect(names(applyListing(products, state({ inStock: true })))).not.toContain("Rawan");
    expect(names(applyListing(products, state({ nickelFree: true })))).toEqual(["Zara", "Ghungroo"]);
    expect(names(applyListing(products, state({ picks: picks({ plating: ["18k-gold"] }) })))).toEqual(["Zara", "Mehr"]);
    expect(names(applyListing(products, state({ picks: picks({ stone: ["zircon"] }) })))).toEqual(["Halo"]);
    expect(names(applyListing(products, state({ picks: picks({ colour: ["rose-gold"] }) })))).toEqual(["Mehr"]);
  });

  it("matches a size only where it can be bought when in-stock is on", () => {
    expect(names(applyListing(products, state({ picks: picks({ size: ["7"] }) })))).toEqual(["Halo", "Band"]);
    expect(names(applyListing(products, state({ inStock: true, picks: picks({ size: ["7"] }) })))).toEqual(["Band"]);
  });

  it("sorts, keeping featured order with in-stock pieces first", () => {
    expect(names(applyListing(products, state()))).toEqual(["Halo", "Zara", "Mehr", "Ghungroo", "Band", "Rawan"]);
    expect(names(applyListing(products, state({ sort: "new" })))[0]).toBe("Zara");
    expect(names(applyListing(products, state({ sort: "price-asc" })))[0]).toBe("Ghungroo");
    expect(names(applyListing(products, state({ sort: "price-desc" })))[0]).toBe("Rawan");
  });

  it("offers only filters with a real choice, counting each option against the other filters", () => {
    const facets = facetsFor(products, state({ picks: picks({ metal: ["brass"] }) }));
    const byKey = Object.fromEntries(facets.map((f) => [f.key, f]));
    expect(Object.keys(byKey)).toEqual(["line", "category", "metal", "plating", "stone", "colour", "size"]);
    // Material counts ignore the material filter itself; others count within Brass.
    expect(byKey.metal.options.find((o) => o.id === "brass")).toMatchObject({ count: 2, checked: true });
    expect(byKey.metal.options.find((o) => o.id === "stainless-steel")?.count).toBe(1);
    expect(byKey.category.options.find((o) => o.id === "rings")?.count).toBe(0);
    expect(byKey.line.options.map((o) => o.label)).toEqual(["Silver", "Fashion"]);
    expect(byKey.size.options.map((o) => o.label)).toEqual(["6", "7", "8", "10"]);

    // One line only: no line filter. One category only: no category filter.
    const rings = products.filter((p) => p.category === "rings" && p.line === "silver");
    expect(facetsFor(rings, state()).map((f) => f.key)).not.toContain("category");
    expect(facetsFor(rings, state()).map((f) => f.key)).not.toContain("line");
    // One stone that only some pieces have still narrows the list; a material every piece shares does not.
    const silver = products.filter((p) => p.line === "silver");
    expect(facetsFor(silver, state()).find((f) => f.key === "stone")?.options.map((o) => o.label)).toEqual(["Zircon"]);
    expect(facetsFor(silver, state()).map((f) => f.key)).not.toContain("metal");
  });

  it("offers nickel-free only when it would change the list", () => {
    expect(offersNickelFree(products, state())).toBe(true);
    expect(offersNickelFree(products.filter((p) => p.line === "silver"), state())).toBe(false);
  });

  it("reads the address strictly, keeping only options this listing has", () => {
    const s = parseListingState("?category=rings,earrings,nope&metal=BRASS&size=7,7&price=5000&stock=1&nickel=1&sort=new&show=50&evil=<x>", products);
    expect(s).toEqual({
      sort: "new",
      price: "5000",
      inStock: true,
      nickelFree: true,
      picks: picks({ category: ["rings", "earrings"], size: ["7"] }),
      show: PAGE_SIZE * 3,
    });
    expect(parseListingState("?price=1&sort=cheap&show=-4&stock=yes", products)).toEqual(state());
    expect(parseListingState("?show=999999", products).show).toBe(PAGE_SIZE * 20);
  });

  it("writes the address without defaults, in a stable order, and reads it back", () => {
    const s = state({ picks: picks({ metal: ["brass"], category: ["rings", "earrings"] }), price: "5000", sort: "price-asc", show: PAGE_SIZE * 2 });
    const query = listingQuery(s);
    expect(query).toBe("?category=rings,earrings&metal=brass&price=5000&sort=price-asc&show=48");
    expect(parseListingState(query, products)).toEqual(s);
    expect(listingQuery(state())).toBe("");
  });

  it("starts from the first page when a filter changes, and clears everything but the sort", () => {
    const s = togglePick(state({ show: PAGE_SIZE * 3 }), "category", "rings");
    expect(s).toMatchObject({ show: PAGE_SIZE, picks: picks({ category: ["rings"] }) });
    expect(togglePick(s, "category", "rings").picks.category).toEqual([]);
    const busy = state({ sort: "new", price: "3000", inStock: true, picks: picks({ metal: ["brass"], size: ["7", "8"] }) });
    expect(activeCount(busy)).toBe(5);
    expect(cleared(busy)).toEqual(state({ sort: "new" }));
  });
});
