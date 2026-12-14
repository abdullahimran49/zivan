"use client";

import { useRef, useState } from "react";
import { JewelPlaceholder } from "@/components/ui/jewel-placeholder";
import type { CatalogPhoto, JewelShape, Line } from "@/lib/catalog-types";
import { GalleryZoom } from "./gallery-zoom";
import { ProductPhoto } from "./photo";

type Shot = { worn: boolean; label: string; photo?: CatalogPhoto };

/**
 * Mobile: full-width swipe gallery with position dots. Desktop: two-column grid of every shot,
 * next to the sticky purchase panel. Real photos come from R2 in WebP at fixed widths. Any photo
 * opens full screen to zoom in (gallery-zoom.tsx).
 */
export function ProductGallery({ name, shape, line, photos = [] }: { name: string; shape: JewelShape; line: Line; photos?: CatalogPhoto[] }) {
  const shots: Shot[] = photos.length
    ? photos.map((p) => ({ worn: p.worn, label: p.alt, photo: p }))
    : [
        { worn: false, label: `${name}, front view` },
        { worn: true, label: `${name}, worn shot` },
        { worn: false, label: `${name}, side view` },
        { worn: true, label: `${name}, worn shot, close up on model` },
      ];
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState<number | null>(null);
  const track = useRef<HTMLDivElement>(null);

  const goTo = (i: number) => {
    const el = track.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: i * el.clientWidth, behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <div className="relative">
      {/* Focusable so keyboard users can scroll the photos with the arrow keys on phones. */}
      <div
        ref={track}
        role="region"
        aria-label={`${name} photos`}
        tabIndex={0}
        onScroll={(e) => setIndex(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
        className="snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] lg:overflow-visible"
      >
        <ul className="flex lg:grid lg:grid-cols-2 lg:gap-2">
          {shots.map((s, i) => (
            <li key={s.photo?.key ?? s.label} className="w-full shrink-0 snap-start lg:w-auto">
              <button type="button" onClick={() => setZoom(i)} className="relative block w-full cursor-zoom-in">
                {/* Named by the photo itself, so the name holds any words shown on it (WCAG 2.5.3). The button is
                    `relative` so this hidden text stays inside its own photo, not off the side of the page. */}
                <span className="sr-only">Zoom in: </span>
                {s.photo ? (
                  <ProductPhoto
                    photo={s.photo}
                    priority={i === 0}
                    sizes="(min-width: 1024px) 30vw, 100vw"
                    alt={`${s.label}, photo ${i + 1} of ${shots.length}`}
                    className="aspect-square w-full bg-ivory lg:aspect-[4/5]"
                  />
                ) : (
                  <JewelPlaceholder
                    shape={shape}
                    line={line}
                    worn={s.worn}
                    label={`${s.label}, photo ${i + 1} of ${shots.length}`}
                    className="aspect-square lg:aspect-[4/5]"
                  />
                )}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="absolute inset-x-0 bottom-3 flex justify-center lg:hidden">
        {shots.map((s, i) => (
          <button
            key={s.photo?.key ?? s.label}
            type="button"
            onClick={() => goTo(i)}
            aria-label={`Show photo ${i + 1}`}
            aria-current={i === index ? "true" : undefined}
            className="flex h-8 w-8 items-center justify-center"
          >
            <span className={`block h-1.5 rounded-full transition-all duration-300 ${i === index ? "w-5 bg-ink" : "w-1.5 bg-ink/30"}`} />
          </button>
        ))}
      </div>
      {zoom !== null && <GalleryZoom name={name} shape={shape} line={line} shots={shots} index={zoom} onIndex={setZoom} onClose={() => setZoom(null)} />}
    </div>
  );
}
