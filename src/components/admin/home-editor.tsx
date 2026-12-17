"use client";

import Link from "next/link";
import { useActionState, useId, useRef, useState, useTransition, type FormEvent } from "react";
import { Film, Trash2 } from "lucide-react";
import {
  confirmHomeVideoAction,
  discardHomeDraftAction,
  publishHomeAction,
  startHomeVideoUploadAction,
  saveHomeDraftAction,
  uploadHomePhotoAction,
  type HomeFormState,
  type HomeStepState,
} from "@/app/admin/(dashboard)/homepage/actions";
import { LIMITS, type HomeContent, type HomeLine, type HomePhoto } from "@/lib/homepage";
import { videoUrl } from "@/lib/media/url";
import { videoFileProblem } from "@/lib/media/video-rules";
import { buttonClass, Checkbox, Notice, SelectField, SubmitButton, TextArea, TextField } from "./form";
import { PhotoUpload, type UploadedPhoto } from "./photo-upload";
import { putVideo, readVideo, UNPLAYABLE } from "./video-upload";

type Collection = { slug: string; name: string };

/**
 * The home page editor: announcement bar, hero and featured rows. Saving makes a draft; the shop
 * keeps showing the published page until the draft is previewed and published.
 *
 * The form is submitted by hand (not with `action=`) so React does not reset what was typed when a
 * save is refused; the person fixes the highlighted field and saves again.
 */
export function HomeEditor({ content, version, collections, notice }: { content: HomeContent; version: string; collections: Collection[]; notice?: string }) {
  const [state, action, pending] = useActionState<HomeFormState, FormData>(saveHomeDraftAction, {});
  const [, startTransition] = useTransition();
  const f = state.fields ?? {};
  const hero = content.hero;
  const options = [{ value: "", label: "No row" }, ...collections.map((c) => ({ value: c.slug, label: c.name }))];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const data = new FormData(event.currentTarget, submitter);
    startTransition(() => action(data));
  }

  return (
    <form onSubmit={submit} className="space-y-10" noValidate aria-busy={pending}>
      <div aria-live="polite">
        {state.error && <Notice tone="error">{state.error}</Notice>}
        {!state.error && notice && <Notice tone="success">{notice}</Notice>}
      </div>
      <input type="hidden" name="version" value={version} />

      <fieldset className="space-y-4">
        <legend className="font-display text-2xl">Announcement bar</legend>
        <p className="text-xs text-stone">The dark strip above the menu on every page. Phones show the first message only. Leave all three empty to hide the bar.</p>
        {Array.from({ length: LIMITS.messages }, (_, i) => (
          <TextField
            key={i}
            label={`Message ${i + 1}`}
            name={`message${i}`}
            defaultValue={content.announcement[i] ?? ""}
            error={f[`message${i}`]}
            maxLength={LIMITS.message}
            autoComplete="off"
          />
        ))}
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="font-display text-2xl">Hero</legend>
        <p className="text-xs text-stone">The first thing shoppers see: a photo, a headline and up to two buttons.</p>
        <PhotoField
          initial={hero.photo}
          altError={f.photoAlt}
          error={f.photoKey ?? f.photoWidth ?? f.photoHeight}
          previewAlt="The hero photo"
          emptyHint="No photo yet: the shop shows its placeholder. Use a portrait or square photo at least 1,200 pixels wide; on phones it is cropped to 4:3."
          altHint="For example: Model wearing the Seher pendant in silver."
        />
        <HeroVideoField initial={hero.video} error={f.videoKey ?? f.videoWidth ?? f.videoHeight} />
        <TextField label="Small line above" name="eyebrow" defaultValue={hero.eyebrow} error={f.eyebrow} maxLength={LIMITS.eyebrow} autoComplete="off" hint="Optional, for example the name of the season's edit." />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Headline" name="headline" defaultValue={hero.headline} error={f.headline} maxLength={LIMITS.headline} autoComplete="off" required />
          <TextField label="Second line (in italics)" name="emphasis" defaultValue={hero.emphasis} error={f.emphasis} maxLength={LIMITS.emphasis} autoComplete="off" hint="Optional." />
        </div>
        <TextArea label="Introduction" name="intro" defaultValue={hero.intro} error={f.intro} maxLength={LIMITS.intro} rows={3} hint="One or two sentences. Optional." />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Main button words" name="primaryLabel" defaultValue={hero.primary.label} error={f.primaryLabel} maxLength={LIMITS.buttonLabel} autoComplete="off" required />
          <TextField label="Main button link" name="primaryHref" defaultValue={hero.primary.href} error={f.primaryHref} maxLength={LIMITS.href} autoComplete="off" spellCheck={false} required hint="A page on this shop, like /silver or /gifts/eid." />
          <TextField label="Second button words" name="secondaryLabel" defaultValue={hero.secondary?.label ?? ""} error={f.secondaryLabel} maxLength={LIMITS.buttonLabel} autoComplete="off" hint="Leave both empty for one button." />
          <TextField label="Second button link" name="secondaryHref" defaultValue={hero.secondary?.href ?? ""} error={f.secondaryHref} maxLength={LIMITS.href} autoComplete="off" spellCheck={false} />
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="font-display text-2xl">Silver and Fashion tiles</legend>
        <p className="text-xs text-stone">The two large tiles under the hero that lead to each line. Without a photo, a tile shows its drawn placeholder.</p>
        <div className="grid gap-8 md:grid-cols-2">
          {(["silver", "fashion"] as const satisfies HomeLine[]).map((key) => {
            const name = key === "silver" ? "Silver" : "Fashion";
            return (
              <PhotoField
                key={key}
                prefix={key}
                label={`${name} Jewelry photo`}
                initial={content.lines[key]}
                altError={f[`${key}PhotoAlt`]}
                error={f[`${key}PhotoKey`] ?? f[`${key}PhotoWidth`] ?? f[`${key}PhotoHeight`]}
                previewAlt={`The ${name} Jewelry tile photo`}
                emptyHint="No photo yet. Use a portrait photo at least 1,200 pixels wide: computers show it tall (5:6), phones crop it to 4:3."
                altHint={key === "silver" ? "For example: Silver rings stacked on a hand." : "For example: Gold-plated hoops worn with a kurta."}
              />
            );
          })}
        </div>
      </fieldset>

      <fieldset className="space-y-4" aria-describedby={f.rows ? "rows-error" : undefined}>
        <legend className="font-display text-2xl">Featured rows</legend>
        <p className="text-xs text-stone">Rows of four pieces from a collection, with a link to see them all. A row whose collection has nothing live is left out.</p>
        {f.rows && <p id="rows-error" className="text-sm text-alert">{f.rows}</p>}
        {Array.from({ length: LIMITS.rows }, (_, i) => {
          const row = content.rows[i];
          return (
            <div key={i} className="grid gap-4 border border-line p-4 sm:grid-cols-3">
              <SelectField label={`Row ${i + 1}: collection`} name={`row${i}Collection`} defaultValue={row?.collection ?? ""} error={f[`row${i}Collection`]} options={options} />
              <TextField label={`Row ${i + 1}: small line above`} name={`row${i}Eyebrow`} defaultValue={row?.eyebrow ?? ""} error={f[`row${i}Eyebrow`]} maxLength={LIMITS.eyebrow} autoComplete="off" />
              <TextField label={`Row ${i + 1}: title`} name={`row${i}Title`} defaultValue={row?.title ?? ""} error={f[`row${i}Title`]} maxLength={LIMITS.rowTitle} autoComplete="off" />
            </div>
          );
        })}
      </fieldset>

      <div className="flex flex-wrap gap-3 border-t border-line pt-6">
        <button type="submit" disabled={pending} className={buttonClass("solid")}>
          {pending ? "Saving…" : "Save draft"}
        </button>
        <button type="submit" name="then" value="preview" disabled={pending} className={buttonClass("outline")}>
          Save and preview
        </button>
      </div>
    </form>
  );
}

/**
 * A home page photo (the hero's, or a line tile's with `prefix`): uploaded, shown and removed here; its
 * key travels with the form in hidden fields (`photoKey`…, or `silverPhotoKey`…).
 */
function PhotoField({
  initial,
  error,
  altError,
  prefix,
  label = "Photo",
  previewAlt,
  emptyHint,
  altHint,
}: {
  initial: HomePhoto | null;
  error?: string;
  altError?: string;
  prefix?: HomeLine;
  label?: string;
  previewAlt: string;
  emptyHint: string;
  altHint: string;
}) {
  const [photo, setPhoto] = useState<UploadedPhoto | null>(initial);
  const name = (part: string) => (prefix ? `${prefix}Photo${part}` : `photo${part}`);
  // Three photo boxes share the page, so each tile's buttons say whose photo they change.
  const line = prefix === "silver" ? "Silver" : prefix === "fashion" ? "Fashion" : null;
  const labels = line ? { upload: `Upload ${line} photo`, replace: `Replace ${line} photo`, remove: `Remove ${line} photo` } : undefined;
  return (
    <div className="space-y-3">
      <p className="text-sm text-ink">{label}</p>
      {photo && (
        <>
          <input type="hidden" name={name("Key")} value={photo.key} />
          <input type="hidden" name={name("Width")} value={photo.width} />
          <input type="hidden" name={name("Height")} value={photo.height} />
        </>
      )}
      <PhotoUpload photo={photo} onChange={setPhoto} upload={uploadHomePhotoAction} previewAlt={previewAlt} error={error} emptyHint={emptyHint} labels={labels} />
      {photo && (
        <TextField
          label={line ? `${line} photo description` : "Photo description"}
          name={name("Alt")}
          defaultValue={initial?.key === photo.key ? initial.alt : ""}
          key={photo.key}
          error={altError}
          maxLength={LIMITS.alt}
          autoComplete="off"
          hint={`For shoppers who cannot see the photo. ${altHint}`}
          required
        />
      )}
    </div>
  );
}

/**
 * The hero's optional desktop video. Uploaded straight to storage from the browser; its key travels
 * with the form in hidden fields, and the home page changes only once the draft is published.
 */
function HeroVideoField({ initial, error }: { initial: HomeContent["hero"]["video"]; error?: string }) {
  const [video, setVideo] = useState(initial);
  const [problem, setProblem] = useState("");
  const [status, setStatus] = useState("");
  const [busy, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const inputId = useId();

  function upload(file: File | undefined) {
    if (!file) return;
    setProblem("");
    start(async () => {
      try {
        const early = videoFileProblem(file.type, file.size);
        if (early) return setProblem(early);
        setStatus("Reading the video…");
        let info;
        try {
          info = await readVideo(file);
        } catch {
          return setProblem(UNPLAYABLE);
        }
        const late = videoFileProblem(file.type, file.size, info.seconds);
        if (late) return setProblem(late);
        const started = await startHomeVideoUploadAction(file.type, file.size);
        if (started.error || !started.key || !started.url) return setProblem(started.error ?? "The upload could not start. Please try again.");
        await putVideo(started.url, file, (p) => setStatus(`Uploading… ${p}%`));
        const confirmed = await confirmHomeVideoAction(started.key, file.size);
        if (confirmed.error) return setProblem(confirmed.error);
        setVideo({ key: started.key, width: info.width, height: info.height });
        setStatus("Video uploaded. Save the draft to keep it.");
      } catch {
        setProblem("The upload did not finish. Check your connection and try again.");
      } finally {
        if (input.current) input.current.value = "";
        setStatus((s) => (s.startsWith("Video uploaded") ? s : ""));
      }
    });
  }

  const message = problem || error;
  return (
    <div className="space-y-3">
      <p className="text-sm text-ink">Video on computers (optional)</p>
      <p className="text-xs text-stone">
        Plays silently on a loop behind the words on computers, with a pause button. Phones, and anyone who asks their device for less motion, see the photo instead. Up to 60 seconds; a short, calm clip works best.
      </p>
      {video && (
        <>
          <input type="hidden" name="videoKey" value={video.key} />
          <input type="hidden" name="videoWidth" value={video.width} />
          <input type="hidden" name="videoHeight" value={video.height} />
          <video controls muted playsInline preload="metadata" aria-label="The hero video" className="aspect-video w-full max-w-sm bg-ivory object-cover">
            <source src={videoUrl(video.key)} type="video/mp4" />
          </video>
        </>
      )}
      <div aria-live="polite" className="space-y-2">
        {message && <p role="alert" className="text-sm text-alert">{message}</p>}
        {status && <p role="status" className="text-sm text-stone">{status}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <input ref={input} id={inputId} type="file" accept="video/mp4,video/quicktime" className="sr-only" disabled={busy} onChange={(e) => upload(e.target.files?.[0])} />
        <label htmlFor={inputId} className={buttonClass("outline", `cursor-pointer ${busy ? "pointer-events-none opacity-60" : ""}`)}>
          <Film className="h-4 w-4" aria-hidden strokeWidth={1.5} /> {busy ? "Uploading…" : video ? "Choose another video" : "Choose a video"}
        </label>
        {video && !busy && (
          <button type="button" onClick={() => { setVideo(null); setStatus("Video removed. Save the draft to keep this."); }} className="flex min-h-11 items-center gap-2 text-sm text-stone hover:text-ink">
            <Trash2 className="h-4 w-4" aria-hidden strokeWidth={1.5} /> Remove the video
          </button>
        )}
      </div>
    </div>
  );
}

/** Publish the saved draft, or throw it away. */
export function DraftActions({ version }: { version: string }) {
  const [published, publish] = useActionState<HomeStepState, FormData>(publishHomeAction, {});
  const [discarded, discard] = useActionState<HomeStepState, FormData>(discardHomeDraftAction, {});
  const error = published.error ?? discarded.error;
  return (
    <div className="space-y-4">
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex flex-wrap items-start gap-3">
        <Link href="/preview/home" prefetch={false} className={buttonClass("outline")}>Preview</Link>
        <form action={publish}>
          <input type="hidden" name="version" value={version} />
          <SubmitButton pendingLabel="Publishing…">Publish</SubmitButton>
        </form>
      </div>
      <form action={discard} className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <input type="hidden" name="version" value={version} />
        <Checkbox label="Yes, discard my draft" name="confirm" value="discard" />
        <SubmitButton pendingLabel="Discarding…" variant="danger">Discard draft</SubmitButton>
      </form>
    </div>
  );
}
