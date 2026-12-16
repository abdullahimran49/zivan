"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { CITY_NOT_LISTED, isListedCity, matchCities, normaliseCity } from "@/lib/pakistan";
import { MAJOR_CITIES, PK_CITIES } from "@/lib/pakistan-cities";

type InputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "list" | "type" | "value" | "onChange" | "role">;
type Group = { label: string; cities: readonly string[] };

const majorCount = MAJOR_CITIES.length;
/** With nothing typed: the big cities, then every city A–Z. */
const everyCity: Group[] = [
  { label: "Big cities", cities: PK_CITIES.slice(0, majorCount) },
  { label: "All cities, A–Z", cities: PK_CITIES.slice(majorCount) },
];

/**
 * A city box with the list of Pakistani cities under it, like a select you can type into: it opens on
 * tap with every city (big cities first, then A–Z), narrows as you type, and understands short forms
 * ("Pindi", "D.G. Khan"). The browser's own suggestion list (`<datalist>`) shows nothing on many phones.
 *
 * `strict` (the default): only a listed city is taken. Leaving the box tidies a short form to the
 * city's name, and anything else is marked with a message (the server refuses it too).
 *
 * The input is left to the browser (React never writes its value), so text typed before the page's
 * script loads is kept, and forms read it as usual. Follows the ARIA combobox pattern: arrow keys move
 * through the list, Enter picks, Escape closes.
 */
export function CityCombobox({ onValue, strict = true, className = "", ...input }: InputProps & { onValue?: (value: string) => void; strict?: boolean }) {
  const listId = useId();
  const box = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState("");
  const [active, setActive] = useState(-1);
  const [unlisted, setUnlisted] = useState(false);

  const groups: Group[] = query.trim() ? [{ label: "", cities: matchCities(query) }] : everyCity;
  const options = open ? groups.flatMap((g) => g.cities) : [];
  // Nothing left to choose once the box holds the one city that matches.
  const done = options.length === 1 && options[0].toLowerCase() === query.trim().toLowerCase();
  const shown = open && !done;
  const nothing = shown && options.length === 0;
  // The page's own error for this box (from the server) already says it; do not say it twice.
  const parentError = input["aria-invalid"] === true || input["aria-invalid"] === "true";
  const showUnlisted = strict && unlisted && !parentError && !open;
  const describedBy = [input["aria-describedby"], showUnlisted ? `${listId}-unlisted` : null].filter(Boolean).join(" ") || undefined;

  const show = () => {
    const value = box.current?.value ?? "";
    // A box that already holds a listed city shows the whole list, so it is easy to pick another.
    setQuery(isListedCity(value) ? "" : value);
    setChosen(isListedCity(value) ? normaliseCity(value) : "");
    setActive(-1);
    setOpen(true);
    // On a phone the keyboard takes half the screen: bring the box to the top so the list has room.
    if (window.matchMedia("(max-width: 767px)").matches) {
      box.current?.scrollIntoView({
        block: "start",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      });
    }
  };
  const pick = (city: string) => {
    if (box.current) box.current.value = city;
    onValue?.(city);
    setChosen(city);
    setUnlisted(false);
    setOpen(false);
    setActive(-1);
  };
  const settle = () => {
    setOpen(false);
    const value = box.current?.value.trim() ?? "";
    if (!value) return setUnlisted(false);
    if (isListedCity(value)) {
      const city = normaliseCity(value);
      if (city !== box.current?.value) pick(city);
      else setUnlisted(false);
    } else setUnlisted(true);
  };

  useEffect(() => {
    if (active < 0) return;
    list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  let index = -1;
  return (
    <div className="relative">
      <div className="relative">
        <input
          {...input}
          ref={box}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={shown}
          aria-controls={listId}
          aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
          aria-invalid={parentError || showUnlisted ? true : undefined}
          aria-describedby={describedBy}
          onFocus={(e) => {
            input.onFocus?.(e);
            show();
          }}
          onClick={() => {
            if (!open) show();
          }}
          onInput={(e) => {
            const value = e.currentTarget.value;
            setQuery(value);
            setActive(-1);
            setOpen(true);
            setUnlisted(false);
            onValue?.(value);
          }}
          onBlur={(e) => {
            input.onBlur?.(e);
            settle();
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              if (!open) return show();
              if (options.length === 0) return;
              setActive((i) => (e.key === "ArrowDown" ? (i + 1) % options.length : i <= 0 ? options.length - 1 : i - 1));
            } else if (e.key === "Enter" && shown && options.length > 0) {
              // Enter takes the highlighted city, or the first match when only typing.
              e.preventDefault();
              pick(options[Math.max(active, 0)]);
            } else if (e.key === "Escape" && open) {
              e.preventDefault();
              setOpen(false);
            }
          }}
          className={`${className} scroll-mt-24 pr-11 ${showUnlisted ? "border-alert!" : ""}`}
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label={shown ? "Hide the list of cities" : "Show the list of cities"}
          // Keeps the focus in the box, so the list does not close before it opens.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (open) return setOpen(false);
            box.current?.focus();
            show();
          }}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-ink"
        >
          <ChevronDown
            className={`h-4 w-4 transition-transform duration-300 motion-reduce:transition-none ${shown ? "rotate-180" : ""}`}
            strokeWidth={1.5}
            aria-hidden
          />
        </button>
      </div>
      <div
        ref={list}
        id={listId}
        role="listbox"
        aria-label="Cities"
        hidden={!shown}
        className="absolute inset-x-0 top-full z-30 mt-1 max-h-[min(22rem,55vh)] overflow-y-auto overscroll-contain border border-ink bg-paper"
      >
        {/* Rendered only while open: 280 hidden names would sit in every page that has a city box. */}
        {!shown ? null : nothing ? (
          <p role="presentation" className="px-4 py-3 text-sm text-stone">
            No city matches &ldquo;{query.trim()}&rdquo;. Check the spelling, or pick the nearest city.
          </p>
        ) : (
          groups.map((group) => (
            <div key={group.label || "matches"} role="group" aria-label={group.label || "Matching cities"}>
              {group.label && (
                <p role="presentation" className="label sticky top-0 border-b border-line bg-ivory px-4 py-2 text-[10px] text-stone">
                  {group.label}
                </p>
              )}
              {group.cities.map((city) => {
                index += 1;
                const i = index;
                return (
                  <div
                    key={city}
                    id={`${listId}-${i}`}
                    data-index={i}
                    role="option"
                    aria-selected={i === active}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => pick(city)}
                    onMouseMove={() => i !== active && setActive(i)}
                    className={`flex min-h-11 cursor-pointer items-center justify-between gap-3 border-b border-line px-4 text-base text-ink last:border-b-0 ${i === active ? "bg-ivory" : ""}`}
                  >
                    <span>{city}</span>
                    {city === chosen && <Check className="h-4 w-4 shrink-0 text-gold" strokeWidth={1.5} aria-hidden />}
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>
      {showUnlisted && (
        <p id={`${listId}-unlisted`} className="mt-1.5 text-sm text-alert">
          {CITY_NOT_LISTED}
        </p>
      )}
    </div>
  );
}
