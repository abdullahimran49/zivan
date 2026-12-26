"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Search, Sparkles, X } from "lucide-react";
import { openAssistant } from "@/components/assistant/assistant-store";
import { JewelPlaceholder } from "@/components/ui/jewel-placeholder";
import { lines, productHref, shapeFor } from "@/lib/catalog-types";
import { photoUrl } from "@/lib/media/url";
import { formatPKR } from "@/lib/money";
import { MAX_QUERY_CHARS, type SearchSuggestion } from "@/lib/search";

type Results = { query: string; items: SearchSuggestion[]; total: number };

/** Wait this long after the last key before asking for results. */
const DEBOUNCE_MS = 180;

/**
 * The header search: a dialog with a combobox (WAI-ARIA 1.2 pattern). Results appear as you type,
 * with thumbnails; arrow keys move through them, Enter opens one, or opens the full results page
 * when none is chosen. Escape or the close button closes it and focus returns to the search button.
 * The header search buttons are links to /search, so a click before the page has loaded still works.
 */
export function SearchPanel({ onClose, assistant = false }: { onClose: () => void; assistant?: boolean }) {
  const router = useRouter();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Results | null>(null);
  const [popular, setPopular] = useState<string[]>([]);
  const [active, setActive] = useState(-1);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    input.current?.focus();
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  // Popular searches, once, for the empty panel.
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/search", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => Array.isArray(data?.popular) && setPopular(data.popular.filter((p: unknown) => typeof p === "string")))
      .catch(() => {});
    return () => controller.abort();
  }, []);

  // Results for what is typed, after a pause. A newer query cancels the older request.
  const trimmed = query.trim();
  useEffect(() => {
    if (!trimmed) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, { signal: controller.signal })
        .then((r) => {
          if (!r.ok) throw new Error(String(r.status));
          return r.json();
        })
        .then((data: { items: SearchSuggestion[]; total: number }) => {
          setResults({ query: trimmed, items: data.items, total: data.total });
          setActive(-1);
          setFailed(false);
        })
        .catch((e) => {
          if (e?.name !== "AbortError") setFailed(true);
        });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed]);

  // Only suggestions for what is typed now: while a new query waits, older ones must not be opened.
  const shown = trimmed && results?.query === trimmed ? results : null;
  const items = shown?.items ?? [];
  const listId = `${id}-list`;
  const optionId = (i: number) => `${id}-option-${i}`;
  const allHref = `/search?q=${encodeURIComponent(trimmed)}`;

  // Hands the words typed (or nothing) to the shopping assistant, which opens in its own panel.
  const askAssistant = (question?: string) => {
    onClose();
    openAssistant(question);
  };

  const open = (href: string) => {
    onClose();
    router.push(href);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && items.length) {
      e.preventDefault();
      setActive((a) => (a + 1) % items.length);
    } else if (e.key === "ArrowUp" && items.length) {
      e.preventDefault();
      setActive((a) => (a <= 0 ? items.length - 1 : a - 1));
    } else if (e.key === "Enter" && active >= 0 && items[active]) {
      e.preventDefault();
      open(productHref(items[active]));
    }
  };

  // Keep Tab and Shift+Tab inside the dialog.
  const trapFocus = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== "Tab" || !dialog.current) return;
    const focusable = dialog.current.querySelectorAll<HTMLElement>("a[href], button, input");
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const status = !trimmed
    ? ""
    : failed
      ? "Search is not available right now. Press Enter to try the full search."
      : !shown
        ? ""
        : shown.total === 0
          ? `No pieces match “${shown.query}”.`
          : `${shown.total} ${shown.total === 1 ? "piece" : "pieces"} found. Use the arrow keys to choose one.`;

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Search" onKeyDown={trapFocus}>
      <div className="absolute inset-0 bg-ink/30" onClick={onClose} aria-hidden />
      <div ref={dialog} className="relative max-h-dvh overflow-y-auto bg-paper animate-fade-up">
        <div className="mx-auto max-w-[1440px] px-4 pb-8 md:px-10 md:pb-12">
          <form
            action="/search"
            role="search"
            className="flex h-16 items-center gap-2 border-b border-line md:h-20"
            onSubmit={(e) => {
              e.preventDefault();
              if (trimmed) open(allHref);
            }}
          >
            <Search className="h-5 w-5 shrink-0 text-stone" strokeWidth={1.25} aria-hidden />
            <label htmlFor={`${id}-q`} className="sr-only">
              Search the shop
            </label>
            <input
              ref={input}
              id={`${id}-q`}
              name="q"
              type="search"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={items.length > 0}
              aria-controls={listId}
              aria-activedescendant={active >= 0 ? optionId(active) : undefined}
              value={query}
              maxLength={MAX_QUERY_CHARS}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              enterKeyHint="search"
              placeholder="Search products"
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onKeyDown}
              className="h-12 w-full min-w-0 bg-transparent font-display text-xl text-ink placeholder:text-stone focus:outline-none md:text-3xl"
            />
            <button type="button" onClick={onClose} className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center text-ink" aria-label="Close search">
              <X className="h-5 w-5" strokeWidth={1.25} aria-hidden />
            </button>
          </form>

          <p role="status" className="sr-only">
            {status}
          </p>

          {assistant && !trimmed && (
            <button type="button" onClick={() => askAssistant()} className="mt-6 flex w-full items-center gap-4 border border-line bg-ivory px-5 py-4 text-left transition-colors hover:border-ink">
              <Sparkles className="h-5 w-5 shrink-0 text-gold" strokeWidth={1.5} aria-hidden />
              <span className="min-w-0">
                <span className="block font-display text-xl text-ink">Ask ZIVAN</span>
                <span className="block text-sm text-stone">Describe what you want, like “a silver gift for ammi under 5,000”, and get pieces picked for you.</span>
              </span>
            </button>
          )}

          {assistant && trimmed.length >= 3 && (
            <button type="button" onClick={() => askAssistant(trimmed)} className="mt-4 flex min-h-12 w-full items-center gap-3 border-b border-line py-2 text-left text-sm text-ink hover:bg-ivory">
              <Sparkles className="h-4 w-4 shrink-0 text-gold" strokeWidth={1.5} aria-hidden />
              <span className="min-w-0 truncate">
                Ask ZIVAN: <span className="text-stone">“{trimmed}”</span>
              </span>
            </button>
          )}

          {!trimmed && popular.length > 0 && (
            <div className="pt-6">
              <p className="label text-stone" id={`${id}-popular`}>
                Popular searches
              </p>
              <ul className="mt-4 flex flex-wrap gap-2" aria-labelledby={`${id}-popular`}>
                {popular.map((p) => (
                  <li key={p}>
                    <button type="button" onClick={() => setQuery(p)} className="inline-flex min-h-11 items-center rounded-full border border-line px-5 text-sm text-ink transition-colors hover:border-ink">
                      {p}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <ul id={listId} role="listbox" aria-label="Matching pieces" className={items.length ? "grid gap-x-8 pt-4 md:grid-cols-2 lg:grid-cols-3" : "hidden"}>
            {items.map((p, i) => (
              <li
                key={`${p.line}/${p.slug}`}
                id={optionId(i)}
                role="option"
                aria-selected={i === active}
                onClick={() => open(productHref(p))}
                onMouseMove={() => setActive(i)}
                className={`flex cursor-pointer items-center gap-4 border-b border-line py-3 transition-colors ${i === active ? "bg-ivory" : ""}`}
              >
                {/* Decorative: the option's text names the piece. */}
                <div aria-hidden="true" className="relative h-20 w-16 shrink-0 overflow-hidden">
                  {p.photo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP from R2 (see CLAUDE.md)
                    <img src={photoUrl(p.photo.key, 480)} alt="" width={64} height={80} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                  ) : (
                    <JewelPlaceholder shape={shapeFor(p.category)} line={p.line} label="" className="absolute inset-0" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="label text-[0.6rem] text-stone">
                    {lines[p.line].short} · {p.categoryName}
                  </p>
                  <p className="truncate font-display text-lg text-ink">{p.name}</p>
                  <p className="text-sm text-ink">
                    {p.priceFrom && "From "}
                    {formatPKR(p.priceMinor)}
                    {p.stock === 0 && <span className="ml-2 text-stone">Sold out</span>}
                  </p>
                </div>
              </li>
            ))}
          </ul>

          {shown && shown.total > 0 && (
            <Link href={allHref} onClick={onClose} className="label mt-6 inline-flex min-h-12 items-center bg-ink px-8 text-paper transition-colors hover:bg-ink-soft">
              {shown.total > items.length ? `See all ${shown.total} pieces` : "See results"}
            </Link>
          )}
          {shown && shown.total === 0 && (
            <div className="pt-6">
              <p className="text-sm text-stone">
                No pieces match <span className="break-words text-ink">“{shown.query}”</span>. Check the spelling or try a shorter word.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
