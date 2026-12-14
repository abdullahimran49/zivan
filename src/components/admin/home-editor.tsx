"use client";

import Link from "next/link";
import { useActionState, useId, useRef, useState, useTransition, type FormEvent } from "react";
import { ImagePlus } from "lucide-react";
import {
  discardHomeDraftAction,
  publishHomeAction,
  saveHomeDraftAction,
  uploadHomePhotoAction,
  type HomeFormState,
  type HomeStepState,
} from "@/app/admin/(dashboard)/homepage/actions";
import { LIMITS, type HomeContent, type HomePhoto } from "@/lib/homepage";
import { photoUrl } from "@/lib/media/url";
import { buttonClass, Checkbox, Notice, SelectField, SubmitButton, TextArea, TextField } from "./form";
import { shrinkImage } from "./shrink-image";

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
        <HeroPhotoField initial={hero.photo} altError={f.photoAlt} error={f.photoKey ?? f.photoWidth ?? f.photoHeight} />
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

/** Upload, show and remove the hero photo. The photo's key travels with the form in hidden fields. */
function HeroPhotoField({ initial, error, altError }: { initial: HomePhoto | null; error?: string; altError?: string }) {
  const [photo, setPhoto] = useState<Omit<HomePhoto, "alt"> | null>(initial);
  const [problem, setProblem] = useState("");
  const [busy, startBusy] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const inputId = useId();

  function upload(file: File | undefined) {
    if (!file) return;
    startBusy(async () => {
      setProblem("");
      try {
        const blob = await shrinkImage(file);
        const form = new FormData();
        form.set("photo", blob, "hero.jpg");
        const result = await uploadHomePhotoAction(form);
        if (result.photo) setPhoto(result.photo);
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
      <p className="text-sm text-ink">Photo</p>
      {photo ? (
        <>
          <input type="hidden" name="photoKey" value={photo.key} />
          <input type="hidden" name="photoWidth" value={photo.width} />
          <input type="hidden" name="photoHeight" value={photo.height} />
          {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP (see CLAUDE.md) */}
          <img src={photoUrl(photo.key, 480)} alt="The hero photo" width={photo.width} height={photo.height} className="aspect-[4/3] w-full max-w-sm bg-ivory object-cover" />
        </>
      ) : (
        <p className="text-xs text-stone">No photo yet: the shop shows its placeholder. Use a portrait or square photo at least 1,200 pixels wide; on phones it is cropped to 4:3.</p>
      )}
      {shown && <p role="alert" className="text-sm text-alert">{shown}</p>}
      {busy && <p role="status" className="text-sm text-stone">Uploading…</p>}
      <div className="flex flex-wrap gap-3">
        <label htmlFor={inputId} className={buttonClass("outline", "cursor-pointer gap-2 has-[:focus-visible]:ring-2")}>
          <ImagePlus className="h-4 w-4" aria-hidden />
          {photo ? "Replace photo" : "Upload photo"}
          <input
            ref={input}
            id={inputId}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            className="sr-only"
            disabled={busy}
            onChange={(e) => upload(e.target.files?.[0])}
          />
        </label>
        {photo && (
          <button type="button" onClick={() => setPhoto(null)} className="min-h-11 text-sm text-ink underline underline-offset-4">
            Remove photo
          </button>
        )}
      </div>
      {photo && (
        <TextField
          label="Photo description"
          name="photoAlt"
          defaultValue={initial?.key === photo.key ? initial.alt : ""}
          key={photo.key}
          error={altError}
          maxLength={LIMITS.alt}
          autoComplete="off"
          hint="For shoppers who cannot see the photo, for example: Model wearing the Seher pendant in silver."
          required
        />
      )}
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
