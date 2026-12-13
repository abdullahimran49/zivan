"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from "lucide-react";
import { JewelPlaceholder } from "@/components/ui/jewel-placeholder";
import type { CatalogPhoto, JewelShape, Line } from "@/lib/catalog-types";
import { photoUrl } from "@/lib/media/url";

export type ZoomShot = { worn: boolean; label: string; photo?: CatalogPhoto };

/**
 * A full-screen look at one photo (plan v2, Product: "Gallery with swipe, zoom"). A native modal
 * <dialog>, so focus stays inside, Escape closes it and focus returns to the photo that opened it.
 * Shows the 1600 px photo to fit; "Zoom in" doubles it and the photo scrolls to pan, by finger,
 * trackpad or keyboard. Previous and next (buttons or arrow keys) move through the photos.
 */
export function GalleryZoom({
  name,
  shape,
  line,
  shots,
  index,
  onIndex,
  onClose,
}: {
  name: string;
  shape: JewelShape;
  line: Line;
  shots: ZoomShot[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [zoomed, setZoomed] = useState(false);
  const pan = useRef<HTMLDivElement>(null);
  /** Where to look once zoomed in, as a share of the photo's width and height: the centre, or where it was tapped. */
  const focus = useRef({ x: 0.5, y: 0.5 });
  const shot = shots[index];
  const many = shots.length > 1;

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);

  // Zoomed in, open on the spot asked for rather than the top-left corner.
  useLayoutEffect(() => {
    const el = pan.current;
    if (!zoomed || !el) return;
    el.scrollLeft = focus.current.x * el.scrollWidth - el.clientWidth / 2;
    el.scrollTop = focus.current.y * el.scrollHeight - el.clientHeight / 2;
  }, [zoomed]);

  const toggle = (at = { x: 0.5, y: 0.5 }) => {
    focus.current = at;
    setZoomed((z) => !z);
  };

  const go = (step: number) => {
    setZoomed(false);
    onIndex((index + step + shots.length) % shots.length);
  };

  return (
    <dialog
      ref={dialog}
      aria-label={`${name}, photo ${index + 1} of ${shots.length}`}
      onClose={onClose}
      onKeyDown={(e) => {
        if (!many || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return;
        // Zoomed in, the arrow keys pan the photo instead.
        if (zoomed) return;
        e.preventDefault();
        go(e.key === "ArrowRight" ? 1 : -1);
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-paper p-0 text-ink backdrop:bg-ink/80 open:flex open:animate-fade-up open:flex-col"
    >
      <div className="flex items-center justify-between gap-4 border-b border-line px-4 py-2 md:px-6">
        <p className="text-sm text-stone" aria-live="polite">
          Photo {index + 1} of {shots.length}
        </p>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => toggle()}
            aria-pressed={zoomed}
            className="flex h-11 w-11 items-center justify-center text-ink hover:bg-ivory"
            aria-label={zoomed ? "Zoom out" : "Zoom in"}
          >
            {zoomed ? <ZoomOut className="h-5 w-5" strokeWidth={1.5} aria-hidden /> : <ZoomIn className="h-5 w-5" strokeWidth={1.5} aria-hidden />}
          </button>
          <button type="button" onClick={() => dialog.current?.close()} className="flex h-11 w-11 items-center justify-center text-ink hover:bg-ivory" aria-label="Close">
            <X className="h-5 w-5" strokeWidth={1.5} aria-hidden />
          </button>
        </div>
      </div>

      <div className="relative min-h-0 flex-1">
        {/* Zoomed in, this scrolls to pan; focusable so the arrow keys can move it too. */}
        <div
          ref={pan}
          role="region"
          aria-label={zoomed ? "Zoomed photo, scroll to move around" : "Photo"}
          tabIndex={0}
          className={`h-full w-full ${zoomed ? "overflow-auto" : "flex items-center justify-center overflow-hidden"}`}
        >
          <button
            type="button"
            onClick={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              toggle(box.width && box.height ? { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height } : undefined);
            }}
            className={`block ${zoomed ? "h-[200%] w-[200%] cursor-zoom-out" : "h-full w-full cursor-zoom-in"}`}
            aria-label={zoomed ? "Zoom out" : "Zoom in"}
            tabIndex={-1}
          >
            {shot.photo ? (
              // eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP from R2 (see CLAUDE.md)
              <img src={photoUrl(shot.photo.key, 1600)} alt={shot.label} width={shot.photo.width} height={shot.photo.height} className="h-full w-full object-contain" decoding="async" />
            ) : (
              <JewelPlaceholder shape={shape} line={line} worn={shot.worn} label={shot.label} className="h-full w-full" />
            )}
          </button>
        </div>

        {many && (
          <>
            <button
              type="button"
              onClick={() => go(-1)}
              className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center border border-line bg-paper text-ink hover:border-ink"
              aria-label="Previous photo"
            >
              <ChevronLeft className="h-5 w-5" strokeWidth={1.5} aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center border border-line bg-paper text-ink hover:border-ink"
              aria-label="Next photo"
            >
              <ChevronRight className="h-5 w-5" strokeWidth={1.5} aria-hidden />
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}
