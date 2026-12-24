import { describe, expect, it } from "vitest";
import { categories } from "./catalog-types";
import { products } from "./catalog-sample";
import { buildIndex, cleanQuery, correct, editBudget, editDistance, normalise, parseQuery, popularSearches, searchIndex, stem, SYNONYMS, type SearchDoc } from "./search";

const docs: SearchDoc[] = products.map((p, i) => ({
  id: p.slug,
  slug: p.slug,
  line: p.line,
  category: p.category,
  name: p.name,
  categoryName: categories.find((c) => c.slug === p.category)!.name,
  material: p.material,
  description: p.description,
  priceMinor: p.priceMinor,
  stock: p.stock,
  rank: i,
}));
const index = buildIndex(docs);
const names = (q: string, asYouType = false) => searchIndex(index, q, { asYouType }).results.map((d) => d.name);
/** The first n results, sorted, for asserting on the best matches whatever their order. */
const top = (q: string, n: number) => names(q).slice(0, n).sort();

describe("reading a query", () => {
  it("normalises case, accents and punctuation", () => {
    expect(normalise("  Café — RINGS!! ")).toBe("cafe rings");
    expect(normalise("women’s")).toBe("womens");
    expect(normalise("<script>alert(1)</script>")).toBe("script alert 1 script");
  });

  it("reduces plurals to the singular", () => {
    expect(stem("rings")).toBe("ring");
    expect(stem("necklaces")).toBe("necklace");
    expect(stem("watches")).toBe("watch");
    expect(stem("accessories")).toBe("accessory");
    expect(stem("glass")).toBe("glass");
    expect(stem("set")).toBe("set");
  });

  it("drops filler words and maps Urdu-English spellings", () => {
    expect(parseQuery("silver jewelry for women").map((g) => g.typed)).toEqual(["silver"]);
    expect(parseQuery("jhumki")[0].terms).toEqual(["jhumki", "jhumka", "earring"]);
    expect(parseQuery("Maang Tikka")).toEqual([{ typed: "maang tikka", terms: ["tikka", "headpiece"] }]);
    expect(parseQuery("for the")).toEqual([]);
  });

  it("drops Roman Urdu grammar words, so a sentence finds pieces", () => {
    expect(parseQuery("chandi ki anguthi dikhao").map((g) => g.typed)).toEqual(["chandi", "anguthi"]);
    expect(parseQuery("mujhe shaadi ke liye jhumka chahiye").map((g) => g.typed)).toEqual(["shaadi", "jhumka"]);
    expect(names("chandi ki anguthi").length).toBeGreaterThan(0);
  });

  it("caps the length and the number of words", () => {
    expect(parseQuery("ring ".repeat(40)).length).toBe(6);
    expect(parseQuery("a".repeat(500))[0].typed.length).toBe(80);
    expect(cleanQuery("  silver \n  rings ")).toBe("silver rings");
    expect(cleanQuery(["x"])).toBe("");
    expect(cleanQuery("x".repeat(200)).length).toBe(80);
  });

  it("every synonym maps to lower-case words", () => {
    for (const [key, values] of Object.entries(SYNONYMS)) {
      expect(normalise(key)).toBe(key);
      for (const v of values) expect(normalise(v)).toBe(v);
    }
  });

  it("reads words every JavaScript object answers to as ordinary words", () => {
    for (const word of ["constructor", "Constructors", "valueOf", "__proto__", "toString", "hasOwnProperty"]) {
      expect(() => names(word)).not.toThrow();
      expect(() => names(word, true)).not.toThrow();
    }
    expect(parseQuery("constructor")).toEqual([{ typed: "constructor", terms: ["constructor"] }]);
  });
});

describe("spelling", () => {
  it("measures edits, counting a swapped pair as one", () => {
    expect(editDistance("rign", "ring")).toBe(1);
    expect(editDistance("braclet", "bracelet")).toBe(1);
    expect(editDistance("kitten", "sitting")).toBe(3);
    expect(editDistance("abc", "abcdefgh", 2)).toBe(3);
  });

  it("allows no edits on short words, one on medium and two on long", () => {
    expect([3, 4, 6, 7, 12].map(editBudget)).toEqual([0, 1, 1, 2, 2]);
  });

  it("corrects to the closest catalog word with the same first letter", () => {
    expect(correct(index, "rign")).toEqual(["ring"]);
    expect(correct(index, "neckle")).toEqual(["necklace"]);
    expect(correct(index, "earing")).toEqual(["earring"]);
    // "earing" is two edits from "ring", but the first letter differs, so it is never read as "ring".
    expect(correct(index, "earing")).not.toContain("ring");
    expect(correct(index, "pqrstu")).toEqual([]);
    expect(correct(index, "xyz")).toEqual([]);
  });
});

describe("searching the catalog", () => {
  it("finds a category, singular or plural", () => {
    for (const q of ["ring", "rings", "RINGS"]) {
      expect(top(q, 3)).toEqual(["Ayla Solitaire Ring", "Halo Band Ring", "Laila Stack Rings, set of 3"]);
      // The bridal set's description mentions its ring, so it follows the rings themselves.
      expect(names(q).slice(3)).toEqual(["Noor Bridal Set"]);
    }
  });

  it("does not match a word inside another word", () => {
    expect(names("rings")).not.toContain("Noor Drop Earrings");
    expect(names("earrings")).not.toContain("Halo Band Ring");
  });

  it("tolerates typos", () => {
    expect(names("rign")).toContain("Halo Band Ring");
    expect(names("braclet")).toContain("Saba Chain Bracelet");
    expect(names("neckles")).toContain("Seher Pendant Necklace");
    expect(names("earings")).toEqual(expect.arrayContaining(["Noor Drop Earrings", "Zara Hoops", "Mira Pearl Drops"]));
    expect(names("earings")).not.toContain("Halo Band Ring");
  });

  it("says which word a typo was read as", () => {
    expect(searchIndex(index, "braclet").corrections).toEqual([{ typed: "braclet", read: "bracelet" }]);
    expect(searchIndex(index, "bracelet").corrections).toEqual([]);
    expect(searchIndex(index, "qqqqqq").corrections).toEqual([]);
  });

  it("maps Urdu-English words to the shop's pieces", () => {
    expect(top("jhumka", 3)).toEqual(["Mira Pearl Drops", "Noor Drop Earrings", "Zara Hoops"]);
    expect(names("kara").sort()).toEqual(["Rawan Cuff", "Saba Chain Bracelet", "Sana Cuff"]);
    expect(names("payal").sort()).toEqual(["Ghungroo Anklet", "Mahi Anklet"]);
    expect(top("chandi anguthi", 2)).toEqual(["Ayla Solitaire Ring", "Halo Band Ring"]);
    expect(names("moti")).toEqual(["Mira Pearl Drops"]);
    expect(names("baali")[0]).toBe("Zara Hoops");
  });

  it("needs every word to match, and ranks a name match first", () => {
    expect(top("silver ring", 2)).toEqual(["Ayla Solitaire Ring", "Halo Band Ring"]);
    expect(names("silver ring")).not.toContain("Laila Stack Rings, set of 3");
    expect(top("gold earrings", 2)).toEqual(["Mira Pearl Drops", "Zara Hoops"]);
    expect(names("noor")[0]).toMatch(/^Noor/);
    expect(names("chain").slice(0, 2).sort()).toEqual(["Mehr Layered Chain", "Saba Chain Bracelet"]);
  });

  it("searches materials and descriptions", () => {
    expect(names("zircon").sort()).toEqual(["Ayla Solitaire Ring", "Noor Bridal Set", "Seher Pendant Necklace"]);
    expect(names("925").length).toBeGreaterThan(0);
    expect(names("kundan")).toEqual(["Inaya Kundan Set"]);
  });

  it("matches a half-typed last word only while typing", () => {
    expect(names("neckl", true)).toEqual(expect.arrayContaining(["Seher Pendant Necklace", "Rida Charm Necklace"]));
    expect(names("silver ri", true).slice(0, 2).sort()).toEqual(["Ayla Solitaire Ring", "Halo Band Ring"]);
    expect(names("neckl")).toEqual([]);
  });

  it("returns nothing for empty, filler or unknown queries", () => {
    for (const q of ["", "   ", "for the", "xyzzy", "'; drop table products; --"]) expect(names(q)).toEqual([]);
  });

  it("lists in-stock pieces before sold-out ones of equal relevance", () => {
    const withSoldOut = buildIndex(docs.map((d) => (d.slug === "halo-band-ring" ? { ...d, stock: 0 } : d)));
    const result = searchIndex(withSoldOut, "ring").results.map((d) => d.slug);
    expect(result.slice(0, 3)).toEqual(["ayla-solitaire-ring", "laila-stack-rings", "halo-band-ring"]);
  });

  it("limits results but reports the full count", () => {
    const r = searchIndex(index, "silver", { limit: 2 });
    expect(r.results).toHaveLength(2);
    expect(r.total).toBe(8);
  });

  it("suggests only popular searches that find something", () => {
    const popular = popularSearches(index);
    expect(popular).toContain("Jhumka");
    expect(popular.length).toBeLessThanOrEqual(6);
    for (const q of popular) expect(searchIndex(index, q).total).toBeGreaterThan(0);
    expect(popularSearches(buildIndex([]))).toEqual([]);
  });
});
