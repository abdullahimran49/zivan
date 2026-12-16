"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cities, matchCities } from "@/lib/pakistan";

type InputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "list" | "type" | "value" | "onChange" | "role">;

/**
 * A city box with a list of every Pakistani city under it: opens on focus or with the arrow, narrows
 * as the shopper types, and still takes any town that is not listed. The browser's own suggestion list
 * (`<datalist>`) shows nothing on many phones until something is typed, and nothing at all in some.
 *
 * The input is left to the browser (React never writes its value), so text typed before the page's
 * script loads is kept, and forms read it as usual. Follows the ARIA combobox pattern: arrow keys move
 * through the list, Enter picks, Escape closes.
 */
export function CityCombobox({ onValue, className = "", ...input }: InputProps & { onValue?: (value: string) => void }) {
  const listId = useId();
  const box = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);
  const options = open ? matchCities(query) : [];
  // Nothing left to choose once the box holds the one city that matches.
  const done = options.length === 1 && options[0].toLowerCase() === query.trim().toLowerCase();
  const shown = open && options.length > 0 && !done;

  // A box that already holds a listed city shows the whole list, so it is easy to pick another.
  const show = () => {
    const value = box.current?.value ?? "";
    setQuery(cities.includes(value) ? "" : value);
    setActive(-1);
    setOpen(true);
  };
  const pick = (city: string) => {
    if (box.current) box.current.value = city;
    onValue?.(city);
    setOpen(false);
    setActive(-1);
  };

  useEffect(() => {
    if (active < 0) return;
    list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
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
          onValue?.(value);
        }}
        onBlur={(e) => {
          input.onBlur?.(e);
          setOpen(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) return show();
            if (options.length === 0) return;
            setActive((i) => (e.key === "ArrowDown" ? (i + 1) % options.length : i <= 0 ? options.length - 1 : i - 1));
          } else if (e.key === "Enter" && shown && active >= 0) {
            e.preventDefault();
            pick(options[active]);
          } else if (e.key === "Escape" && open) {
            e.preventDefault();
            setOpen(false);
          } else if (e.key === "Tab") {
            setOpen(false);
          }
        }}
        className={`${className} pr-11`}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label={shown ? "Hide the list of cities" : "Show the list of cities"}
        // Keeps the focus in the box, so the list does not close before it opens.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          box.current?.focus();
          if (open) setOpen(false);
          else show();
        }}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-stone hover:text-ink"
      >
        <ChevronDown className={`h-4 w-4 transition-transform duration-300 motion-reduce:transition-none ${shown ? "rotate-180" : ""}`} strokeWidth={1.5} aria-hidden />
      </button>
      <ul
        ref={list}
        id={listId}
        role="listbox"
        aria-label="Cities"
        hidden={!shown}
        className="absolute inset-x-0 top-full z-30 mt-1 max-h-64 overflow-y-auto overscroll-contain border border-ink bg-paper py-1"
      >
        {options.map((city, i) => (
          <li
            key={city}
            id={`${listId}-${i}`}
            data-index={i}
            role="option"
            aria-selected={i === active}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => pick(city)}
            onMouseMove={() => i !== active && setActive(i)}
            className={`flex min-h-11 cursor-pointer items-center px-4 text-base text-ink ${i === active ? "bg-ivory" : ""}`}
          >
            {city}
          </li>
        ))}
      </ul>
    </div>
  );
}
