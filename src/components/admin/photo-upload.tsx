"use client";

import { useId, useRef, useState, useTransition } from "react";
import { ImagePlus } from "lucide-react";
import { photoUrl } from "@/lib/media/url";
import { buttonClass } from "./button-class";
import { shrinkImage } from "./shrink-image";

export type UploadedPhoto = { key: string; width: number; height: number };
type Upload = (form: FormData) => Promise<{ error?: string; photo?: UploadedPhoto }>;

/**
 * Upload, show, replace and remove one photo. The photo is shrunk in the browser, stored by the given
 * server action, and handed to `onChange`; the parent decides how it travels with its form. Nothing
 * is published by uploading.
 */
export function PhotoUpload({
  photo,
  onChange,
  upload,
  previewAlt,
  emptyHint,
  error,
  labels = { upload: "Upload photo", replace: "Replace photo", remove: "Remove photo" },
}: {
  photo: UploadedPhoto | null;
  onChange: (photo: UploadedPhoto | null) => void;
  upload: Upload;
  previewAlt: string;
  emptyHint?: string;
  error?: string;
  labels?: { upload: string; replace: string; remove: string };
}) {
  const [problem, setProblem] = useState("");
  const [busy, startBusy] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const inputId = useId();

  function send(file: File | undefined) {
    if (!file) return;
    startBusy(async () => {
      setProblem("");
      try {
        const blob = await shrinkImage(file);
        const form = new FormData();
        form.set("photo", blob, "photo.jpg");
        const result = await upload(form);
        if (result.photo) onChange(result.photo);
        else setProblem(result.error ?? "The upload did not finish. Try again.");
      } catch (e) {
        setProblem(e instanceof Error && e.message.includes(":") ? e.message : "The upload did not finish. Check your connection and try again.");
      }
      if (input.current) input.current.value = "";
    });
  }

  const shown = problem || error;
  return (
    <div className="space-y-3">
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP (see CLAUDE.md)
        <img src={photoUrl(photo.key, 480)} alt={previewAlt} width={photo.width} height={photo.height} className="aspect-[4/3] w-full max-w-sm bg-ivory object-cover" />
      ) : (
        emptyHint && <p className="text-xs text-stone">{emptyHint}</p>
      )}
      {shown && <p role="alert" className="text-sm text-alert">{shown}</p>}
      {busy && <p role="status" className="text-sm text-stone">Uploading…</p>}
      <div className="flex flex-wrap gap-3">
        <label htmlFor={inputId} className={buttonClass("outline", "cursor-pointer gap-2 has-[:focus-visible]:ring-2")}>
          <ImagePlus className="h-4 w-4" aria-hidden />
          {photo ? labels.replace : labels.upload}
          <input
            ref={input}
            id={inputId}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            className="sr-only"
            disabled={busy}
            onChange={(e) => send(e.target.files?.[0])}
          />
        </label>
        {photo && (
          <button type="button" onClick={() => onChange(null)} className="min-h-11 text-sm text-ink underline underline-offset-4">
            {labels.remove}
          </button>
        )}
      </div>
    </div>
  );
}
