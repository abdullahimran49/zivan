"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, ImagePlus, Trash2 } from "lucide-react";
import { deletePhotoAction, movePhotoAction, updatePhotoAction, uploadPhotoAction } from "@/app/admin/(dashboard)/products/actions";
import { photoUrl } from "@/lib/media/url";
import { Notice, buttonClass } from "./form";
import { shrinkImage as shrink } from "./shrink-image";

/** `small`: shorter side under PHOTO_QUALITY.goodEdge (worked out on the server). */
type Photo = { id: string; key: string; alt: string; isWorn: boolean; small?: boolean };

export function PhotoManager({ productId, productName, photos, readOnly }: { productId: string; productName: string; photos: Photo[]; readOnly: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<string>("");
  const [errors, setErrors] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [busy, startBusy] = useTransition();
  const inputId = useId();

  function upload(files: FileList | null) {
    if (!files?.length) return;
    const list = [...files];
    startBusy(async () => {
      const problems: string[] = [];
      const notes: string[] = [];
      for (const [i, file] of list.entries()) {
        setProgress(`Uploading ${i + 1} of ${list.length}…`);
        try {
          const blob = await shrink(file);
          const form = new FormData();
          form.set("photo", blob, file.name.replace(/\.\w+$/, "") + ".jpg");
          const result = await uploadPhotoAction(productId, form);
          if (result.error) problems.push(`${file.name}: ${result.error}`);
          for (const w of result.warnings ?? []) notes.push(`${file.name}: added. ${w}`);
        } catch (error) {
          problems.push(error instanceof Error && error.message.includes(":") ? error.message : `${file.name}: the upload did not finish. Check your connection and try again.`);
        }
      }
      setErrors(problems);
      setWarnings(notes);
      setProgress(problems.length === list.length ? "" : `${list.length - problems.length} uploaded.`);
      if (input.current) input.current.value = "";
      router.refresh();
    });
  }

  return (
    <section aria-labelledby="photos-heading" className="border border-line bg-paper p-5 sm:p-6">
      <h2 id="photos-heading" className="font-display text-2xl">Photos</h2>
      <p className="mt-1 text-xs text-stone">The first photo shows in listings. Plan: one plain packshot and one worn shot, at least.</p>

      <div className="mt-4 space-y-3" aria-live="polite">
        {errors.length > 0 && (
          <Notice tone="error">
            <ul className="space-y-1">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </Notice>
        )}
        {progress && <p role="status" className="text-sm text-stone">{progress}</p>}
        {warnings.length > 0 && (
          <div className="border border-line bg-ivory px-4 py-3 text-sm text-ink">
            <p className="font-medium">Worth replacing</p>
            <ul className="mt-1 space-y-1">
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {photos.length === 0 && <p className="mt-4 text-sm text-stone">No photos yet.</p>}
      <ol className="mt-4 space-y-4">
        {photos.map((photo, i) => (
          <PhotoItem key={photo.id} photo={photo} index={i} count={photos.length} productName={productName} readOnly={readOnly} />
        ))}
      </ol>

      {!readOnly && (
        <div className="mt-5">
          <input
            ref={input}
            id={inputId}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif"
            multiple
            className="sr-only"
            onChange={(e) => upload(e.target.files)}
            disabled={busy}
          />
          <label htmlFor={inputId} className={buttonClass("outline", `w-full cursor-pointer ${busy ? "pointer-events-none opacity-60" : ""}`)}>
            <ImagePlus className="h-4 w-4" aria-hidden strokeWidth={1.5} /> {busy ? "Uploading…" : "Add photos"}
          </label>
          <p className="mt-2 text-xs text-stone">JPEG, PNG or WebP, at least 600 pixels on the short side. Square or 4:5 crops look best.</p>
        </div>
      )}
    </section>
  );
}

function PhotoItem({ photo, index, count, productName, readOnly }: { photo: Photo; index: number; count: number; productName: string; readOnly: boolean }) {
  const router = useRouter();
  const [alt, setAlt] = useState(photo.alt);
  const [worn, setWorn] = useState(photo.isWorn);
  const [error, setError] = useState<string>("");
  const [saved, setSaved] = useState(false);
  const [busy, start] = useTransition();
  const altId = useId();
  const changed = alt !== photo.alt || worn !== photo.isWorn;

  function act(work: () => Promise<{ error?: string }>, after?: () => void) {
    setError("");
    setSaved(false);
    start(async () => {
      const result = await work();
      if (result.error) return setError(result.error);
      after?.();
      router.refresh();
    });
  }

  return (
    <li className="grid grid-cols-[96px_1fr] gap-4 border-b border-line pb-4 last:border-0">
      {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP */}
      <img src={photoUrl(photo.key, 480)} alt={photo.alt || `${productName}, photo ${index + 1}`} width={96} height={120} className="aspect-[4/5] w-24 bg-ivory object-cover" />
      <div className="min-w-0 space-y-2">
        <label htmlFor={altId} className="block text-xs text-stone">
          Photo {index + 1}{index === 0 ? " (shown in listings)" : ""}: describe it
        </label>
        {photo.small && <p className="text-xs text-alert">Small photo: it may look soft on large screens. A larger one is better.</p>}
        <input
          id={altId}
          value={alt}
          onChange={(e) => setAlt(e.target.value)}
          // Saved on leaving the box: pressing the piece's own Save would otherwise drop a typed description.
          onBlur={() => {
            if (changed && !busy) act(() => updatePhotoAction(photo.id, alt, worn), () => setSaved(true));
          }}
          maxLength={200}
          disabled={readOnly || busy}
          className="min-h-11 w-full border border-line bg-paper px-3 text-sm focus:border-ink focus:outline-none"
        />
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={worn}
            onChange={(e) => {
              const next = e.target.checked;
              setWorn(next);
              act(() => updatePhotoAction(photo.id, alt, next), () => setSaved(true));
            }}
            disabled={readOnly || busy}
            className="h-5 w-5 accent-ink"
          />
          Worn shot
        </label>
        {error && <p role="alert" className="text-sm text-alert">{error}</p>}
        {saved && <p role="status" className="text-sm text-stone">Saved.</p>}
        {!readOnly && (
          <div className="flex flex-wrap items-center gap-1">
            {changed && (
              <button type="button" disabled={busy} onClick={() => act(() => updatePhotoAction(photo.id, alt, worn), () => setSaved(true))} className={buttonClass("solid", "min-h-11 px-4")}>
                Save
              </button>
            )}
            <IconButton label={`Move photo ${index + 1} up`} disabled={busy || index === 0} onClick={() => act(() => movePhotoAction(photo.id, -1))}>
              <ArrowUp className="h-4 w-4" aria-hidden strokeWidth={1.5} />
            </IconButton>
            <IconButton label={`Move photo ${index + 1} down`} disabled={busy || index === count - 1} onClick={() => act(() => movePhotoAction(photo.id, 1))}>
              <ArrowDown className="h-4 w-4" aria-hidden strokeWidth={1.5} />
            </IconButton>
            <IconButton
              label={`Remove photo ${index + 1}`}
              disabled={busy}
              onClick={() => window.confirm("Remove this photo? This cannot be undone.") && act(() => deletePhotoAction(photo.id))}
            >
              <Trash2 className="h-4 w-4" aria-hidden strokeWidth={1.5} />
            </IconButton>
          </div>
        )}
      </div>
    </li>
  );
}

function IconButton({ label, children, ...rest }: { label: string; children: React.ReactNode; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} title={label} className="flex h-11 w-11 items-center justify-center text-stone hover:text-ink disabled:opacity-30" {...rest}>
      {children}
    </button>
  );
}
