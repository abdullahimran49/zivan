"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { Film, Trash2 } from "lucide-react";
import { removeVideoAction, saveVideoAction, startVideoUploadAction, updateVideoAltAction } from "@/app/admin/(dashboard)/products/actions";
import { photoUrl, videoUrl } from "@/lib/media/url";
import { VIDEO_RULES, videoFileProblem } from "@/lib/media/video-rules";
import { Notice, buttonClass } from "./form";
import { putVideo as put, readVideo, UNPLAYABLE } from "./video-upload";

type Video = { key: string; alt: string };

/**
 * The piece's one optional video (plan: "up to 10 images and 1 video"). The file goes straight from
 * the browser to storage; the browser also takes the poster frame shown before it plays.
 */
export function VideoManager({ productId, productName, video, readOnly }: { productId: string; productName: string; video: Video | null; readOnly: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [alt, setAlt] = useState(video?.alt ?? "");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, start] = useTransition();
  const fileId = useId();
  const altId = useId();

  function upload() {
    setError("");
    if (!file) return setError("Choose a video first.");
    if (!alt.trim()) return setError("Describe the video for people who cannot see it.");
    start(async () => {
      try {
        const early = videoFileProblem(file.type, file.size);
        if (early) return setError(early);
        setStatus("Reading the video…");
        let info;
        try {
          info = await readVideo(file);
        } catch {
          return setError(UNPLAYABLE);
        }
        const problem = videoFileProblem(file.type, file.size, info.seconds);
        if (problem) return setError(problem);
        const started = await startVideoUploadAction(productId, file.type, file.size);
        if (started.error || !started.key || !started.url) return setError(started.error ?? "The upload could not start. Please try again.");
        await put(started.url, file, (p) => setStatus(`Uploading… ${p}%`));
        setStatus("Saving…");
        const form = new FormData();
        form.set("key", started.key);
        form.set("bytes", String(file.size));
        form.set("alt", alt.trim());
        form.set("width", String(info.width));
        form.set("height", String(info.height));
        form.set("poster", info.poster, "poster.jpg");
        const saved = await saveVideoAction(productId, form);
        if (saved.error) return setError(saved.error);
        setStatus("Video added.");
        setFile(null);
        if (input.current) input.current.value = "";
        router.refresh();
      } catch {
        setError("The upload did not finish. Check your connection and try again.");
      } finally {
        setStatus((s) => (s === "Video added." ? s : ""));
      }
    });
  }

  function act(work: () => Promise<{ error?: string }>, done: string) {
    setError("");
    start(async () => {
      const result = await work();
      if (result.error) return setError(result.error);
      setStatus(done);
      router.refresh();
    });
  }

  return (
    <section aria-labelledby="video-heading" className="border border-line bg-paper p-5 sm:p-6">
      <h2 id="video-heading" className="font-display text-2xl">Video</h2>
      <p className="mt-1 text-xs text-stone">Optional: one short clip (up to {VIDEO_RULES.maxSeconds} seconds) shown second in the gallery. It never plays by itself.</p>

      <div className="mt-4 space-y-3" aria-live="polite">
        {error && <Notice tone="error">{error}</Notice>}
        {status && <p role="status" className="text-sm text-stone">{status}</p>}
      </div>

      {video && (
        <div className="mt-4 space-y-3">
          <video controls playsInline preload="none" poster={photoUrl(video.key, 480)} aria-label={`${video.alt || productName}, video`} className="aspect-[4/5] w-full max-w-60 bg-ivory object-cover">
            <source src={videoUrl(video.key)} type="video/mp4" />
          </video>
        </div>
      )}

      {!readOnly && (
        <div className="mt-4 space-y-3">
          <div>
            <label htmlFor={altId} className="block text-xs text-stone">Describe the video</label>
            <input
              id={altId}
              value={alt}
              onChange={(e) => setAlt(e.target.value)}
              maxLength={200}
              disabled={busy}
              placeholder="For example: the hoops turning in daylight"
              className="mt-1 min-h-11 w-full border border-line bg-paper px-3 text-sm focus:border-ink focus:outline-none"
            />
          </div>
          {video && alt.trim() !== video.alt && !file && (
            <button type="button" disabled={busy} onClick={() => act(() => updateVideoAltAction(productId, alt), "Saved.")} className={buttonClass("solid", "min-h-11 px-4")}>
              Save description
            </button>
          )}
          <div>
            <input
              ref={input}
              id={fileId}
              type="file"
              accept="video/mp4,video/quicktime"
              className="sr-only"
              disabled={busy}
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                setError("");
              }}
            />
            <label htmlFor={fileId} className={buttonClass("outline", `w-full cursor-pointer ${busy ? "pointer-events-none opacity-60" : ""}`)}>
              <Film className="h-4 w-4" aria-hidden strokeWidth={1.5} /> {file ? `Chosen: ${file.name}` : video ? "Choose a new video" : "Choose a video"}
            </label>
            <p className="mt-2 text-xs text-stone">MP4, or an iPhone video, under {VIDEO_RULES.maxBytes / 1024 / 1024} MB. Square or upright looks best.</p>
          </div>
          {file && (
            <button type="button" disabled={busy} onClick={upload} className={buttonClass("solid", "w-full")}>
              {busy ? "Uploading…" : video ? "Replace the video" : "Upload video"}
            </button>
          )}
          {video && !file && (
            <button
              type="button"
              disabled={busy}
              onClick={() => window.confirm("Remove the video? This cannot be undone.") && act(() => removeVideoAction(productId), "Video removed.")}
              className="flex min-h-11 items-center gap-2 text-sm text-stone hover:text-ink disabled:opacity-40"
            >
              <Trash2 className="h-4 w-4" aria-hidden strokeWidth={1.5} /> Remove the video
            </button>
          )}
        </div>
      )}
    </section>
  );
}
