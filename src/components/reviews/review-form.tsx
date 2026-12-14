"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Star, X } from "lucide-react";
import { submitReviewAction } from "@/app/(shop)/order/[token]/review/[item]/actions";
import { shrinkImage } from "@/components/admin/shrink-image";
import { REVIEW_RULES, type ReviewErrors } from "@/lib/reviews/rules";

const input = "w-full border bg-paper px-4 text-base text-ink placeholder:text-stone focus:border-ink focus:outline-none";
const words = ["", "Poor", "Not great", "Good", "Very good", "Love it"];

type Photo = { id: number; blob: Blob; url: string };

/**
 * A customer's review of one piece. Submits with onSubmit + a transition (not a form action) so a
 * refused review keeps what was typed and the photos picked.
 */
export function ReviewForm({ token, itemId }: { token: string; itemId: string }) {
  const [rating, setRating] = useState(0);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [errors, setErrors] = useState<ReviewErrors>({});
  const [busy, setBusy] = useState(false);
  const [pending, startTransition] = useTransition();
  const nextId = useRef(1);
  const fileInput = useRef<HTMLInputElement>(null);
  const formError = useRef<HTMLParagraphElement>(null);

  // Free the previews' memory when the form goes away.
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  async function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    const room = REVIEW_RULES.maxPhotos - photos.length;
    const picked = [...files].slice(0, room);
    setBusy(true);
    setErrors((e) => ({ ...e, photos: files.length > room ? `Add up to ${REVIEW_RULES.maxPhotos} photos.` : undefined }));
    try {
      const added: Photo[] = [];
      for (const file of picked) {
        if (!file.type.startsWith("image/") && !/\.(heic|heif)$/i.test(file.name)) throw new Error(`${file.name} is not a photo.`);
        // Three of these and the text stay under the 4 MB request limit; still sharp at full size.
        const blob = await shrinkImage(file, { maxEdge: 1600, maxBytes: 1.2 * 1024 * 1024 });
        const url = URL.createObjectURL(blob);
        urls.current.push(url);
        added.push({ id: nextId.current++, blob, url });
      }
      setPhotos((p) => [...p, ...added]);
    } catch (error) {
      setErrors((e) => ({ ...e, photos: error instanceof Error ? error.message : "That photo could not be added." }));
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  function removePhoto(id: number) {
    setPhotos((p) => p.filter((x) => x.id !== id));
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.delete("photos");
    photos.forEach((p, i) => form.append("photos", p.blob, `photo-${i + 1}.jpg`));
    startTransition(async () => {
      const result = await submitReviewAction(token, itemId, form);
      setErrors(result?.errors ?? {});
      if (result?.errors) requestAnimationFrame(() => (result.errors?.form ? formError.current?.focus() : document.querySelector<HTMLElement>("[aria-invalid=true]")?.focus()));
    });
  }

  const shown = rating;
  return (
    <form onSubmit={onSubmit} noValidate className="mt-8 space-y-8">
      {errors.form && (
        <p ref={formError} tabIndex={-1} role="alert" className="border border-alert px-4 py-3 text-sm text-alert focus:outline-none">
          {errors.form}
        </p>
      )}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />

      <fieldset aria-describedby={errors.rating ? "rating-error" : "rating-word"}>
        <legend className="mb-3 text-sm text-ink">Your rating</legend>
        <div className="flex items-center gap-4">
          <div className="flex">
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n} className="relative cursor-pointer p-1.5">
                <input
                  type="radio"
                  name="rating"
                  value={n}
                  checked={rating === n}
                  onChange={() => setRating(n)}
                  aria-invalid={errors.rating && n === 1 ? true : undefined}
                  className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
                <span className="sr-only">{n === 1 ? "1 star" : `${n} stars`}, {words[n]}</span>
                <Star
                  aria-hidden
                  strokeWidth={1.25}
                  className={`h-8 w-8 transition-colors duration-300 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink ${n <= shown ? "fill-ink text-ink" : "text-stone"}`}
                />
              </label>
            ))}
          </div>
          <span id="rating-word" className="text-sm text-stone" aria-live="polite">{words[rating]}</span>
        </div>
        {errors.rating && <p id="rating-error" className="mt-2 text-sm text-alert">{errors.rating}</p>}
      </fieldset>

      <div>
        <label htmlFor="title" className="mb-2 block text-sm text-ink">Title <span className="text-stone">(optional)</span></label>
        <input id="title" name="title" type="text" maxLength={REVIEW_RULES.titleMax} placeholder="For example: Perfect everyday ring" aria-invalid={errors.title ? true : undefined} aria-describedby={errors.title ? "title-error" : undefined} className={`${input} min-h-12 ${errors.title ? "border-alert" : "border-line"}`} />
        {errors.title && <p id="title-error" className="mt-1.5 text-sm text-alert">{errors.title}</p>}
      </div>

      <div>
        <label htmlFor="body" className="mb-2 block text-sm text-ink">Your review</label>
        <textarea id="body" name="body" rows={5} maxLength={REVIEW_RULES.bodyMax} placeholder="How does it look and feel? How is the fit and the finish?" aria-invalid={errors.body ? true : undefined} aria-describedby={errors.body ? "body-error body-hint" : "body-hint"} className={`${input} py-3 ${errors.body ? "border-alert" : "border-line"}`} />
        <p id="body-hint" className="mt-1.5 text-xs text-stone">English or Urdu. Please leave out phone numbers and links.</p>
        {errors.body && <p id="body-error" className="mt-1.5 text-sm text-alert">{errors.body}</p>}
      </div>

      <div>
        <p id="photos-label" className="text-sm text-ink">Photos <span className="text-stone">(optional, up to {REVIEW_RULES.maxPhotos})</span></p>
        <p className="mt-1 text-xs text-stone">Show the piece being worn. Photos appear once we have checked them; we remove location details.</p>
        <ul aria-label="Photos added" className="mt-3 flex flex-wrap gap-3">
          {photos.map((p, i) => (
            <li key={p.id} className="relative h-24 w-24">
              {/* eslint-disable-next-line @next/next/no-img-element -- a local preview of the customer's own photo */}
              <img src={p.url} alt={`Photo ${i + 1} you added`} className="h-full w-full object-cover" />
              <button type="button" onClick={() => removePhoto(p.id)} aria-label={`Remove photo ${i + 1}`} className="absolute -right-2 -top-2 flex h-8 w-8 items-center justify-center rounded-full border border-line bg-paper text-ink hover:border-ink">
                <X className="h-4 w-4" aria-hidden />
              </button>
            </li>
          ))}
          {photos.length < REVIEW_RULES.maxPhotos && (
            <li>
              <label className={`flex h-24 w-24 cursor-pointer items-center justify-center border border-dashed text-center text-xs text-ink focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink hover:border-ink ${errors.photos ? "border-alert" : "border-stone"}`}>
                {busy ? "Adding…" : "Add photo"}
                <input ref={fileInput} type="file" name="photos" accept="image/*" multiple disabled={busy} onChange={(e) => addPhotos(e.target.files)} aria-labelledby="photos-label" aria-describedby={errors.photos ? "photos-error" : undefined} className="sr-only" />
              </label>
            </li>
          )}
        </ul>
        {errors.photos && <p id="photos-error" role="alert" className="mt-2 text-sm text-alert">{errors.photos}</p>}
      </div>

      <div className="border-t border-line pt-6">
        <p className="text-xs leading-relaxed text-stone">Your first name, last initial and city are shown with your review, never your full name or number. We check every review before it appears.</p>
        <button type="submit" disabled={pending || busy} className="label mt-6 flex min-h-13 w-full items-center justify-center bg-ink px-8 text-paper transition-colors hover:bg-ink-soft disabled:cursor-not-allowed disabled:bg-mist disabled:text-stone">
          {pending ? "Sending…" : "Send review"}
        </button>
      </div>
    </form>
  );
}
