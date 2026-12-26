/**
 * Shop search (plan v2: "Results as you type with thumbnails; typo tolerant; popular searches;
 * Urdu-English spellings mapped"). Pure, so it is tested without a database: the catalog module
 * builds a small index of live pieces (cached, tag `catalog`) and this file ranks it.
 *
 * How a query is read:
 *   1. Normalised: lower case, accents and punctuation removed, at most MAX_QUERY_CHARS / MAX_WORDS.
 *   2. Filler words ("for", "jewelry") are dropped. Urdu-English spellings and shoppers' words map to
 *      the shop's own words through SYNONYMS ("jhumka" -> earrings, "kara" -> bangle, cuff, bracelet).
 *   3. A word the catalog does not contain is corrected to the closest word it does contain
 *      (edit distance, first letter kept), so "rign" finds rings and "braclet" finds bracelets.
 *   4. The last word may be half typed, so it also matches as a prefix ("neckl").
 *   5. Every word must match the piece somewhere; name beats category beats material beats description.
 */

export const MAX_QUERY_CHARS = 80;
export const MAX_WORDS = 6;
/** Results shown while typing. */
export const SUGGEST_LIMIT = 6;
/** Most results the search page lists. */
export const PAGE_LIMIT = 60;

/** Words that say nothing about which piece is wanted. */
const FILLER = new Set(["a", "an", "the", "and", "or", "for", "of", "with", "in", "on", "to", "my", "her", "his", "me", "women", "womens", "woman", "ladies", "lady", "girls", "girl", "jewelry", "jewellery", "jewelery", "jewels", "zivan", "buy", "online", "price", "pakistan",
  // Roman Urdu grammar and asking words ("chandi ki anguthi dikhao"): they name no piece.
  "ki", "ka", "ke", "ko", "se", "mein", "aur", "wala", "wali", "wale", "chahiye", "chaiye", "dikhao", "dikhaen", "dikhayein", "batao", "mujhe", "liye", "kuch", "koi", "hai", "hain"]);

/**
 * Urdu-English spellings and shoppers' words, mapped to the words the catalog uses. A piece named in
 * Urdu ("Noor Jhumka") still matches its own name, because the original word is always searched too.
 * Two-word keys are read before single words.
 */
export const SYNONYMS: Record<string, string[]> = {
  // Earrings
  jhumka: ["earring"],
  jhumki: ["jhumka", "earring"],
  jhumkay: ["jhumka", "earring"],
  jhumke: ["jhumka", "earring"],
  jhumkey: ["jhumka", "earring"],
  jumka: ["jhumka", "earring"],
  jumki: ["jhumka", "earring"],
  bali: ["hoop", "earring"],
  baali: ["hoop", "earring"],
  baliyan: ["hoop", "earring"],
  baaliyan: ["hoop", "earring"],
  bunde: ["earring"],
  bunday: ["earring"],
  bundey: ["earring"],
  tops: ["stud", "earring"],
  earing: ["earring"],
  // Bangles and bracelets
  kara: ["bangle", "cuff", "bracelet"],
  karra: ["bangle", "cuff", "bracelet"],
  kada: ["bangle", "cuff", "bracelet"],
  kadaa: ["bangle", "cuff", "bracelet"],
  kangan: ["bangle", "cuff", "bracelet"],
  churi: ["bangle", "bracelet"],
  churiyan: ["bangle", "bracelet"],
  choori: ["bangle", "bracelet"],
  chooriyan: ["bangle", "bracelet"],
  chudi: ["bangle", "bracelet"],
  bangle: ["bracelet", "cuff"],
  // Anklets
  payal: ["anklet"],
  paayal: ["anklet"],
  pazeb: ["anklet"],
  pajeb: ["anklet"],
  panjeb: ["anklet"],
  jhanjhar: ["anklet"],
  jhanjar: ["anklet"],
  // Necklaces
  haar: ["necklace"],
  mala: ["necklace"],
  maala: ["necklace"],
  locket: ["pendant", "necklace"],
  guluband: ["choker", "necklace"],
  galoband: ["choker", "necklace"],
  choker: ["necklace"],
  // Rings
  anguthi: ["ring"],
  angoothi: ["ring"],
  angothi: ["ring"],
  challa: ["ring", "band"],
  chhalla: ["ring", "band"],
  chhala: ["ring", "band"],
  // Nose and head pieces
  nath: ["nose"],
  nathni: ["nath", "nose"],
  koka: ["nose"],
  tikka: ["headpiece"],
  teeka: ["tikka", "headpiece"],
  tika: ["tikka", "headpiece"],
  "maang tikka": ["tikka", "headpiece"],
  "mang tikka": ["tikka", "headpiece"],
  "matha patti": ["headpiece"],
  jhoomar: ["headpiece"],
  jhumar: ["jhoomar", "headpiece"],
  // Materials
  chandi: ["silver"],
  chaandi: ["silver"],
  sona: ["gold"],
  sunehri: ["gold"],
  moti: ["pearl"],
  motti: ["pearl"],
  // Occasions
  dulhan: ["bridal"],
  shadi: ["bridal"],
  shaadi: ["bridal"],
  wedding: ["bridal"],
};

/** Lower case, accents gone, anything but letters and digits turned into single spaces. */
export function normalise(text: string) {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export const words = (text: string) => normalise(text).split(" ").filter(Boolean);

/** English plurals to their singular, enough for a jewellery catalog ("necklaces", "earrings", "bodies"). */
export function stem(word: string) {
  if (word.length <= 3) return word;
  if (word.endsWith("ies") && word.length > 4) return `${word.slice(0, -3)}y`;
  if (/(ches|shes|xes|sses|zes)$/.test(word)) return word.slice(0, -2);
  if (word.endsWith("s") && !word.endsWith("ss") && !word.endsWith("us")) return word.slice(0, -1);
  return word;
}

/** Edits allowed when correcting a word of this length: none under 4 letters, then 1, then 2. */
export const editBudget = (length: number) => (length < 4 ? 0 : length < 7 ? 1 : 2);

/**
 * Optimal string alignment distance (insertions, deletions, substitutions and swapped neighbours),
 * giving up once it is certain to exceed `max`.
 */
export function editDistance(a: string, b: string, max = Infinity) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows: number[][] = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(rows[i - 1][j] + 1, row[j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, rows[i - 2][j - 2] + 1);
      row.push(d);
      best = Math.min(best, d);
    }
    if (best > max) return max + 1;
    rows.push(row);
  }
  return rows[a.length][b.length];
}

/** One word of the query, and the catalog words that count as a match for it. */
export type QueryGroup = { typed: string; terms: string[] };

/** A word's synonyms. Only the list's own entries count: every object also answers to "constructor". */
const synonymsOf = (word: string): string[] | undefined => (Object.hasOwn(SYNONYMS, word) ? SYNONYMS[word] : undefined);

/** Splits a query into groups: each typed word (or two-word Urdu term) with its synonyms. */
export function parseQuery(query: string): QueryGroup[] {
  const list = words(query.slice(0, MAX_QUERY_CHARS));
  const groups: QueryGroup[] = [];
  for (let i = 0; i < list.length && groups.length < MAX_WORDS; i++) {
    const pair = `${list[i]} ${list[i + 1] ?? ""}`;
    const pairSynonyms = list[i + 1] ? synonymsOf(pair) : undefined;
    if (pairSynonyms) {
      groups.push({ typed: pair, terms: [...new Set(pairSynonyms.map(stem))] });
      i++;
      continue;
    }
    const word = list[i];
    if (FILLER.has(word)) continue;
    const base = stem(word);
    const mapped = synonymsOf(word) ?? synonymsOf(base) ?? [];
    groups.push({ typed: word, terms: [...new Set([base, ...mapped.map(stem)])] });
  }
  return groups;
}

/** What the index keeps per live piece: enough to rank it and show it in the results list. */
export type SearchDoc = {
  id: string;
  slug: string;
  line: "silver" | "fashion";
  category: string;
  name: string;
  categoryName: string;
  material: string;
  description: string;
  priceMinor: number;
  compareAtMinor?: number;
  /** Options cost different amounts: the price is where they start. */
  priceFrom?: true;
  stock: number;
  photo?: { key: string; alt: string };
  /** Merchandised order, lowest first: the tie-break. */
  rank: number;
};

/** A result while typing: what the results list shows, nothing more. */
export type SearchSuggestion = Omit<SearchDoc, "description" | "rank" | "id">;

type Field = "name" | "category" | "material" | "description";
const WEIGHT: Record<Field, number> = { name: 10, category: 8, material: 6, description: 3 };
const FIELDS = Object.keys(WEIGHT) as Field[];
const LINE_WORDS = { silver: "silver jewelry", fashion: "fashion jewelry" } as const;

type IndexedDoc = { doc: SearchDoc; stems: Record<Field, Set<string>> };
export type SearchIndex = { docs: IndexedDoc[]; vocabulary: Set<string>; byInitial: Map<string, string[]> };

export function buildIndex(docs: SearchDoc[]): SearchIndex {
  const vocabulary = new Set<string>();
  const indexed = docs.map((doc) => {
    const text: Record<Field, string> = {
      name: doc.name,
      category: `${doc.categoryName} ${LINE_WORDS[doc.line]}`,
      material: doc.material,
      description: doc.description,
    };
    const stems = {} as Record<Field, Set<string>>;
    for (const field of FIELDS) {
      stems[field] = new Set(words(text[field]).map(stem));
      for (const s of stems[field]) vocabulary.add(s);
    }
    return { doc, stems };
  });
  const byInitial = new Map<string, string[]>();
  for (const word of vocabulary) byInitial.set(word[0], [...(byInitial.get(word[0]) ?? []), word]);
  return { docs: indexed, vocabulary, byInitial };
}

/**
 * The catalog words a query term stands for: itself if the catalog uses it, otherwise the closest
 * words within the edit budget that start with the same letter. Returns [] when nothing is close.
 */
export function correct(index: SearchIndex, term: string): string[] {
  if (index.vocabulary.has(term)) return [term];
  if (editBudget(term.length) === 0) return [];
  let best = Infinity;
  let found: string[] = [];
  for (const word of index.byInitial.get(term[0]) ?? []) {
    // The budget follows the longer word, so a shortened "neckle" can still reach "necklace".
    const budget = editBudget(Math.max(term.length, word.length));
    const d = editDistance(term, word, budget);
    if (d > budget) continue;
    if (d < best) [best, found] = [d, [word]];
    else if (d === best) found.push(word);
  }
  return found;
}

/** Catalog words a query word matches, each with how close a reading it is (1 = the word itself). */
type Matcher = { exact: Map<string, number>; prefix?: string };

function score(entry: IndexedDoc, m: Matcher) {
  let best = 0;
  for (const field of FIELDS) {
    const stems = entry.stems[field];
    let hit = 0;
    for (const [s, closeness] of m.exact) if (stems.has(s)) hit = Math.max(hit, WEIGHT[field] * closeness);
    if (!hit && m.prefix && field !== "description") for (const s of stems) if (s.startsWith(m.prefix)) hit = WEIGHT[field] * 0.7;
    best = Math.max(best, hit);
  }
  return best;
}

export type SearchResult = {
  results: SearchDoc[];
  total: number;
  /** Typed words that were read as another catalog word, for "Showing results for". */
  corrections: { typed: string; read: string }[];
};

/**
 * Ranks live pieces for a query. `asYouType` lets the last word match as a prefix, for results
 * while typing. An empty or filler-only query returns nothing.
 */
export function searchIndex(index: SearchIndex, query: string, { limit = PAGE_LIMIT, asYouType = false } = {}): SearchResult {
  const groups = parseQuery(query);
  if (groups.length === 0) return { results: [], total: 0, corrections: [] };

  const corrections: SearchResult["corrections"] = [];
  const matchers: Matcher[] = groups.map((g, i) => {
    // Only what the shopper typed is spell-corrected; synonyms are the shop's own words, used as they are.
    const phrase = g.typed.includes(" ");
    const [own, ...mapped] = phrase ? ["", ...g.terms] : g.terms;
    // Synonyms are listed most specific first ("baali": hoop, then earring), so later ones count a little less.
    const exact = new Map<string, number>();
    mapped.forEach((t, n) => {
      if (index.vocabulary.has(t) && !exact.has(t)) exact.set(t, 0.9 - 0.05 * n);
    });
    const fixed = phrase ? [] : correct(index, own);
    for (const w of fixed) exact.set(w, 1);
    if (fixed.length > 0 && fixed[0] !== own && mapped.length === 0) corrections.push({ typed: g.typed, read: fixed[0] });
    const last = asYouType && i === groups.length - 1 && !g.typed.includes(" ") && g.typed.length >= 2;
    return { exact, prefix: last ? g.typed : undefined };
  });

  const ranked: { doc: SearchDoc; score: number }[] = [];
  for (const entry of index.docs) {
    let total = 0;
    for (const m of matchers) {
      const s = score(entry, m);
      if (s === 0) {
        total = 0;
        break;
      }
      total += s;
    }
    if (total > 0) ranked.push({ doc: entry.doc, score: total });
  }
  ranked.sort((a, b) => b.score - a.score || Number(b.doc.stock > 0) - Number(a.doc.stock > 0) || a.doc.rank - b.doc.rank);
  return { results: ranked.slice(0, limit).map((r) => r.doc), total: ranked.length, corrections: corrections.length && ranked.length ? corrections : [] };
}

/**
 * Searches suggested before anything is typed. Each is shown only if it finds at least one live
 * piece, so a suggestion never leads to an empty page.
 */
export const POPULAR_SEARCHES = ["Jhumka", "Silver rings", "Kara", "Pendant", "Anklet", "Bridal set", "Hoops", "Zircon"];

export function popularSearches(index: SearchIndex, count = 6) {
  return POPULAR_SEARCHES.filter((q) => searchIndex(index, q, { limit: 1 }).total > 0).slice(0, count);
}

/** The query as it should appear in a URL or a heading: trimmed and capped, nothing else changed. */
export const cleanQuery = (value: unknown) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, MAX_QUERY_CHARS) : "");
