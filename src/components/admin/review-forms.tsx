"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import { removeReviewPhotoAction, replyToReviewAction, setReviewStatusAction, type ReviewActionResult } from "@/app/admin/(dashboard)/reviews/actions";
import { photoUrl } from "@/lib/media/url";
import { REVIEW_RULES } from "@/lib/reviews/rules";
import { buttonClass } from "./button-class";
import { Notice, TextArea } from "./form";

/** onSubmit + startTransition (not action=), so a refused reply keeps its text; refreshes once saved. */
function useSubmit(work: (form: FormData) => Promise<ReviewActionResult>) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ReviewActionResult>({});
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    if (submitter?.name) data.set(submitter.name, submitter.value);
    startTransition(async () => {
      const r = await work(data);
      setResult(r);
      if (r.done) router.refresh();
    });
  };
  return { pending, result, onSubmit };
}

function Result({ result }: { result: ReviewActionResult }) {
  if (result.error) return <Notice tone="error">{result.error}</Notice>;
  if (result.done) return <Notice tone="success">{result.done}</Notice>;
  return null;
}

/**
 * Where Publish and Hide report back. A review that moves to another queue leaves the list when the
 * page refreshes, taking its own buttons with it, so their result is shown here, above the list.
 */
const FlashContext = createContext<((message: string) => void) | null>(null);

export function ReviewFlash({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState("");
  return (
    <FlashContext value={setMessage}>
      {message && (
        <div className="mt-6">
          <Notice tone="success">{message}</Notice>
        </div>
      )}
      {children}
    </FlashContext>
  );
}

type Props = { id: string; version: string };

/** Publish or hide, whichever the review is not already. */
export function StatusButtons({ id, version, status }: Props & { status: string }) {
  const flash = useContext(FlashContext);
  const router = useRouter();
  const { pending, result, onSubmit } = useSubmit(async (form) => {
    const r = await setReviewStatusAction(form);
    // Shown above the list, which outlives this review's card; errors stay here, by the buttons.
    if (r.done && flash) {
      flash(r.done);
      router.refresh();
      return {};
    }
    return r;
  });
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="version" value={version} />
      <div className="flex flex-wrap gap-2">
        {status !== "PUBLISHED" && (
          <button type="submit" name="status" value="PUBLISHED" disabled={pending} className={buttonClass("solid")}>
            {pending ? "Saving…" : "Publish"}
          </button>
        )}
        {status !== "HIDDEN" && (
          <button type="submit" name="status" value="HIDDEN" disabled={pending} className={buttonClass("outline")}>
            {pending ? "Saving…" : "Hide"}
          </button>
        )}
      </div>
      <Result result={result} />
    </form>
  );
}

export function ReplyForm({ id, version, reply }: Props & { reply: string | null }) {
  const { pending, result, onSubmit } = useSubmit(replyToReviewAction);
  return (
    <details className="group" open={Boolean(reply) || undefined}>
      <summary className="label inline-flex min-h-11 cursor-pointer list-none items-center text-ink underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden">
        {reply ? "Edit reply" : "Reply"}
      </summary>
      <form onSubmit={onSubmit} className="mt-2 space-y-3">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="version" value={version} />
        <TextArea
          label="Public reply from the shop"
          name="reply"
          rows={3}
          defaultValue={reply ?? ""}
          maxLength={REVIEW_RULES.replyMax}
          hint="Shown under the review once it is published. Leave empty and save to remove the reply."
        />
        <button type="submit" disabled={pending} className={buttonClass("outline")}>
          {pending ? "Saving…" : "Save reply"}
        </button>
        <Result result={result} />
      </form>
    </details>
  );
}

/** A review photo with a button to take it off (a face, an address, the wrong piece). */
export function ReviewPhoto({ id, version, photoKey, index }: Props & { photoKey: string; index: number }) {
  const { pending, result, onSubmit } = useSubmit(removeReviewPhotoAction);
  return (
    <li className="relative">
      <a href={photoUrl(photoKey, 1600)} target="_blank" rel="noopener" className="block h-24 w-24 overflow-hidden bg-ivory">
        {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP */}
        <img src={photoUrl(photoKey, 480)} alt={`Customer photo ${index + 1} (opens full size)`} className="h-full w-full object-cover" />
      </a>
      <form
        onSubmit={(e) => {
          if (!window.confirm("Remove this photo from the review? It is deleted and cannot be brought back.")) {
            e.preventDefault();
            return;
          }
          onSubmit(e);
        }}
      >
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="version" value={version} />
        <input type="hidden" name="key" value={photoKey} />
        <button type="submit" disabled={pending} aria-label={`Remove photo ${index + 1}`} className="absolute -right-2 -top-2 flex h-8 w-8 items-center justify-center rounded-full border border-line bg-paper text-ink hover:border-alert hover:text-alert">
          <X className="h-4 w-4" aria-hidden />
        </button>
      </form>
      {result.error && <p className="mt-1 w-24 text-xs text-alert">{result.error}</p>}
    </li>
  );
}
