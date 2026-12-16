"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { FileSpreadsheet, FolderOpen, ImagePlus } from "lucide-react";
import { checkImportAction, importAction, type CheckState, type ImportState } from "@/app/admin/(dashboard)/products/import/actions";
import { uploadPhotoAction } from "@/app/admin/(dashboard)/products/actions";
import { matchPhotos } from "@/lib/admin/bulk-import";
import { buttonClass } from "./button-class";
import { Notice } from "./form";
import { shrinkImage } from "./shrink-image";

type Upload = { done: number; total: number; failed: { piece: string; file: string; error: string }[]; warned: { piece: string; file: string; warning: string }[] };

/**
 * Bulk upload: check a CSV (nothing is saved), choose the photos, then import every piece as a
 * draft in one go and upload the photos one by one (each shrunk in the browser first, as in the
 * product editor). Sent by hand rather than with action=, so the chosen files stay chosen when a
 * check finds problems.
 */
export function BulkImportForm() {
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [check, setCheck] = useState<CheckState | null>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const [result, setResult] = useState<ImportState | null>(null);
  const [upload, setUpload] = useState<Upload | null>(null);
  const [pending, startTransition] = useTransition();

  const pieces = useMemo(() => check?.pieces ?? [], [check]);
  const ready = !!file && pieces.length > 0 && !check?.errors?.length;
  const matched = useMemo(
    () =>
      matchPhotos(
        photos.map((p) => ({ name: p.name, path: p.webkitRelativePath || p.name })),
        pieces.map((p) => p.handle),
      ),
    [photos, pieces],
  );
  const uploading = upload !== null && upload.done < upload.total;

  // Leaving while photos upload would lose the rest: ask first.
  useEffect(() => {
    if (!uploading) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", stay);
    return () => window.removeEventListener("beforeunload", stay);
  }, [uploading]);

  function chooseFile(next: File | null) {
    setFile(next);
    setCheck(null);
    setResult(null);
    setUpload(null);
    if (!next) return;
    const data = new FormData();
    data.set("file", next);
    startTransition(async () => setCheck(await checkImportAction(data)));
  }

  function addPhotos(list: FileList | null) {
    if (!list) return;
    const incoming = [...list].filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name));
    // Choosing again adds to what was chosen; the same file twice is kept once.
    setPhotos((now) => [...now, ...incoming.filter((f) => !now.some((n) => n.name === f.name && n.size === f.size && (n.webkitRelativePath || n.name) === (f.webkitRelativePath || f.name)))]);
  }

  function runImport() {
    if (!file || !ready) return;
    const data = new FormData();
    data.set("file", file);
    startTransition(async () => {
      const done = await importAction(data);
      setResult(done);
      if (!done.created) return;
      const queue = done.created.flatMap((c) => (matched.byHandle.get(c.handle) ?? []).map((m) => ({ piece: c, photo: photos[m.file], worn: m.worn })));
      const state: Upload = { done: 0, total: queue.length, failed: [], warned: [] };
      setUpload({ ...state });
      for (const job of queue) {
        try {
          const blob = await shrinkImage(job.photo);
          const form = new FormData();
          form.set("photo", blob, `${job.photo.name.replace(/\.[^.]+$/, "")}.jpg`);
          if (job.worn) form.set("isWorn", "on");
          const out = await uploadPhotoAction(job.piece.id, form);
          if (out.error) state.failed.push({ piece: job.piece.name, file: job.photo.name, error: out.error });
          for (const warning of out.warnings ?? []) state.warned.push({ piece: job.piece.name, file: job.photo.name, warning });
        } catch {
          state.failed.push({ piece: job.piece.name, file: job.photo.name, error: "This photo could not be read or sent." });
        }
        state.done += 1;
        setUpload({ ...state, failed: [...state.failed], warned: [...state.warned] });
      }
    });
  }

  if (result?.created) {
    const finished = !upload || upload.done === upload.total;
    return (
      <section aria-labelledby="import-done" className="space-y-6">
        <h2 id="import-done" className="font-display text-2xl">
          {result.created.length} {result.created.length === 1 ? "piece" : "pieces"} added as drafts
        </h2>
        {upload && upload.total > 0 && (
          <div>
            <p className="text-sm text-ink" role="status">
              {finished ? `Photos: ${upload.done - upload.failed.length} of ${upload.total} uploaded.` : `Uploading photos: ${upload.done} of ${upload.total}. Keep this page open.`}
            </p>
            <progress className="mt-2 h-2 w-full accent-ink" max={upload.total} value={upload.done} aria-label="Photos uploaded" />
          </div>
        )}
        {upload && upload.failed.length > 0 && (
          <Notice tone="error">
            <p>These photos were not added. Add them from the piece&apos;s page:</p>
            <ul className="mt-2 list-disc pl-5">
              {upload.failed.map((f, i) => (
                <li key={i}>
                  {f.piece}: {f.file} ({f.error})
                </li>
              ))}
            </ul>
          </Notice>
        )}
        {upload && upload.warned.length > 0 && (
          <div className="border border-line bg-ivory p-4 text-sm">
            <p className="text-ink">Added, but worth a second look:</p>
            <ul className="mt-2 list-disc pl-5 text-stone">
              {upload.warned.map((w, i) => (
                <li key={i}>
                  {w.piece}, {w.file}: {w.warning}
                </li>
              ))}
            </ul>
          </div>
        )}
        {finished && (
          <>
            <p className="text-sm text-stone">Drafts are not on the shop yet. Check each one, then put them live from the products list (tick them and choose Put live).</p>
            <ul className="divide-y divide-line border-y border-line">
              {result.created.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-4 py-3">
                  <span className="text-sm text-ink">{c.name}</span>
                  <Link href={`/admin/products/${c.id}`} className="label text-ink underline underline-offset-4">
                    Open<span className="sr-only"> {c.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-3">
              <Link href="/admin/products?status=DRAFT" className={buttonClass("solid")}>
                See the drafts
              </Link>
              <button type="button" className={buttonClass("outline")} onClick={() => (chooseFile(null), setPhotos([]), fileInput.current && (fileInput.current.value = ""))}>
                Import another file
              </button>
            </div>
          </>
        )}
      </section>
    );
  }

  return (
    <div className="space-y-10">
      <section aria-labelledby="step-file" className="space-y-4">
        <h2 id="step-file" className="font-display text-2xl">
          1. The spreadsheet
        </h2>
        <p className="max-w-2xl text-sm text-stone">
          One row per size or option; rows with the same handle are one piece. Start from the template, fill it in Excel or Google Sheets, and save it as CSV (Excel: File → Save As → CSV UTF-8. Google Sheets: File → Download →
          CSV). Up to 200 pieces a file.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <a href="/admin/products/import/template" className={buttonClass("outline")} download>
            <FileSpreadsheet className="h-4 w-4" aria-hidden strokeWidth={1.5} /> Download the template
          </a>
          <label className={buttonClass("solid", "cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink")}>
            Choose the CSV file
            <input ref={fileInput} type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => chooseFile(e.target.files?.[0] ?? null)} />
          </label>
          {file && <span className="text-sm text-stone">{file.name}</span>}
        </div>
        {pending && !check && (
          <p className="text-sm text-stone" role="status">
            Checking the file…
          </p>
        )}
        {check?.error && <Notice tone="error">{check.error}</Notice>}
        {check?.errors && check.errors.length > 0 && (
          <Notice tone="error">
            <p>
              Nothing was saved. Fix {check.errors.length === 1 ? "this row" : `these ${check.errors.length} problems`} in the spreadsheet, save it again and choose it here:
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {check.errors.slice(0, 50).map((e, i) => (
                <li key={i}>
                  {e.row > 0 && <strong>Row {e.row}</strong>}
                  {e.column && <> · {e.column}</>}
                  {(e.row > 0 || e.column) && ": "}
                  {e.message}
                </li>
              ))}
            </ul>
            {check.errors.length > 50 && <p className="mt-2">…and {check.errors.length - 50} more.</p>}
          </Notice>
        )}
        {check?.warnings && check.warnings.length > 0 && (
          <ul className="list-disc space-y-1 border border-line bg-ivory p-4 pl-8 text-sm text-stone">
            {check.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        )}
        {ready && (
          <div className="overflow-x-auto" role="region" aria-label="Pieces in the file" tabIndex={0}>
            <table className="w-full min-w-[640px] text-left text-sm">
              <caption className="pb-3 text-left text-ink">
                {pieces.length} {pieces.length === 1 ? "piece" : "pieces"} from {check?.rowCount} rows, ready to add as drafts.
              </caption>
              <thead className="label text-stone">
                <tr className="border-b border-line">
                  <th scope="col" className="py-2 pr-4 font-normal">
                    Piece
                  </th>
                  <th scope="col" className="py-2 pr-4 font-normal">
                    Line · category
                  </th>
                  <th scope="col" className="py-2 pr-4 font-normal">
                    Options
                  </th>
                  <th scope="col" className="py-2 pr-4 font-normal">
                    Price
                  </th>
                  <th scope="col" className="py-2 pr-4 font-normal">
                    Stock
                  </th>
                  <th scope="col" className="py-2 pr-4 font-normal">
                    Photos
                  </th>
                  <th scope="col" className="py-2 font-normal">
                    Rows
                  </th>
                </tr>
              </thead>
              <tbody>
                {pieces.map((p) => (
                  <tr key={p.handle} className="border-b border-line">
                    <th scope="row" className="py-2 pr-4 font-normal text-ink">
                      {p.name}
                      <span className="block text-xs text-stone">{p.handle}</span>
                    </th>
                    <td className="py-2 pr-4">
                      {p.line} · {p.category}
                    </td>
                    <td className="py-2 pr-4">{p.options}</td>
                    <td className="py-2 pr-4">{p.price}</td>
                    <td className="py-2 pr-4">{p.stock}</td>
                    <td className="py-2 pr-4">{matched.byHandle.get(p.handle)?.length ?? 0}</td>
                    <td className="py-2">{p.rows}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="step-photos" className="space-y-4">
        <h2 id="step-photos" className="font-display text-2xl">
          2. Photos <span className="text-base text-stone">(optional)</span>
        </h2>
        <p className="max-w-2xl text-sm text-stone">
          Name each photo after its piece&apos;s handle: <code>zara-hoops.jpg</code>, <code>zara-hoops-2.jpg</code>, <code>zara-hoops-3-worn.jpg</code> (“worn” marks a worn shot). Or give each piece a folder named after
          its handle. The first photo is the main one. Photos are made smaller before they are sent.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <label className={buttonClass("outline", "cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink")}>
            <ImagePlus className="h-4 w-4" aria-hidden strokeWidth={1.5} /> Choose photos
            <input type="file" accept="image/*,.heic,.heif" multiple className="sr-only" onChange={(e) => (addPhotos(e.target.files), (e.target.value = ""))} />
          </label>
          <label className={buttonClass("outline", "cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink")}>
            <FolderOpen className="h-4 w-4" aria-hidden strokeWidth={1.5} /> Choose a folder
            <input type="file" multiple className="sr-only" {...({ webkitdirectory: "" } as object)} onChange={(e) => (addPhotos(e.target.files), (e.target.value = ""))} />
          </label>
          {photos.length > 0 && (
            <button type="button" className="label text-ink underline underline-offset-4" onClick={() => setPhotos([])}>
              Clear photos
            </button>
          )}
        </div>
        {photos.length > 0 && (
          <div className="text-sm" role="status">
            <p className="text-ink">
              {photos.length} {photos.length === 1 ? "photo" : "photos"} chosen
              {pieces.length > 0 && `: ${photos.length - matched.unmatched.length} matched to ${matched.byHandle.size} ${matched.byHandle.size === 1 ? "piece" : "pieces"}`}.
            </p>
            {pieces.length > 0 && matched.unmatched.length > 0 && (
              <p className="mt-1 text-stone">
                Not matched to any piece, so they will be left out: {matched.unmatched.slice(0, 10).join(", ")}
                {matched.unmatched.length > 10 && ` and ${matched.unmatched.length - 10} more`}.
              </p>
            )}
            {matched.tooMany.length > 0 && <p className="mt-1 text-stone">A piece can have up to 12 photos; the first 12 are used for: {matched.tooMany.join(", ")}.</p>}
            {!pieces.length && <p className="mt-1 text-stone">Choose the spreadsheet to see which photos match which pieces.</p>}
          </div>
        )}
      </section>

      <section aria-labelledby="step-import" className="space-y-4">
        <h2 id="step-import" className="font-display text-2xl">
          3. Import
        </h2>
        <p className="max-w-2xl text-sm text-stone">Every piece is added as a draft, all together or not at all. Nothing shows on the shop until you put pieces live.</p>
        {result?.error && <Notice tone="error">{result.error}</Notice>}
        <button type="button" className={buttonClass("solid")} disabled={!ready || pending} onClick={runImport}>
          {pending && check ? "Importing…" : ready ? `Import ${pieces.length} ${pieces.length === 1 ? "piece" : "pieces"} as drafts` : "Import"}
        </button>
      </section>
    </div>
  );
}
