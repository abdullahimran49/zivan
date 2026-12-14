"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { eraseCustomerAction, saveTagsAction, type CustomerActionResult } from "@/app/admin/(dashboard)/customers/actions";
import { TAG_LIMITS } from "@/lib/customers";
import { buttonClass } from "./button-class";
import { Notice, TextField } from "./form";

/**
 * Submits with onSubmit + startTransition rather than action=, so React does not reset what was
 * typed when the server refuses it. Refreshes the page once the change is saved.
 */
function useSubmit(work: (form: FormData) => Promise<CustomerActionResult>) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<CustomerActionResult>({});
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(async () => {
      const r = await work(data);
      setResult(r);
      if (r.done) router.refresh();
    });
  };
  return { pending, result, onSubmit };
}

function Result({ result }: { result: CustomerActionResult }) {
  if (result.error) return <Notice tone="error">{result.error}</Notice>;
  if (result.done) return <Notice tone="success">{result.done}</Notice>;
  return null;
}

export function TagsForm({ id, tags, version }: { id: string; tags: string[]; version: string }) {
  const { pending, result, onSubmit } = useSubmit(saveTagsAction);
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <Result result={result} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="version" value={version} />
      <TextField
        label="Your tags"
        name="tags"
        defaultValue={tags.join(", ")}
        maxLength={TAG_LIMITS.maxTags * (TAG_LIMITS.maxLength + 2)}
        autoComplete="off"
        hint={`Separate with commas, for example: Wholesale, Bridal. Up to ${TAG_LIMITS.maxTags}. VIP, Repeat and Risky are worked out from orders.`}
      />
      <button type="submit" disabled={pending} aria-disabled={pending} className={buttonClass("outline")}>
        {pending ? "Saving…" : "Save tags"}
      </button>
    </form>
  );
}

/** Erase on request: the number must be typed again, and the box ticked. */
export function EraseForm({ id }: { id: string }) {
  const { pending, result, onSubmit } = useSubmit(eraseCustomerAction);
  const [sure, setSure] = useState(false);
  return (
    <details className="group border-t border-line pt-4">
      <summary className={buttonClass("danger", "cursor-pointer list-none")}>Erase personal details…</summary>
      <form onSubmit={onSubmit} className="mt-4 space-y-4">
        <Result result={result} />
        <input type="hidden" name="id" value={id} />
        <p className="text-sm text-stone">
          For a customer who asks to be forgotten. Their name, email, addresses, wishlist, reviews, tags and the notes on their orders are removed for good.
          Orders keep their numbers, pieces, amounts and city for the shop&rsquo;s accounts. This cannot be undone.
        </p>
        <TextField label="Type their mobile number to confirm" name="confirm" inputMode="tel" autoComplete="off" required />
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="h-5 w-5 accent-ink" />
          The customer asked for this, and I understand it cannot be undone.
        </label>
        <button type="submit" disabled={!sure || pending} aria-disabled={!sure || pending} className={buttonClass("danger")}>
          {pending ? "Erasing…" : "Erase personal details"}
        </button>
      </form>
    </details>
  );
}
