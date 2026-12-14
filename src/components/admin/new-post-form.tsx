"use client";

import { useActionState, useTransition, type FormEvent } from "react";
import { createPostAction, type PageFormState } from "@/app/admin/(dashboard)/pages/actions";
import { buttonClass, Notice, TextField } from "./form";

/** A new journal post's title and address. Submitted by hand so a refused save keeps what was typed. */
export function NewPostForm() {
  const [state, action, pending] = useActionState<PageFormState, FormData>(createPostAction, {});
  const [, startTransition] = useTransition();
  const f = state.fields ?? {};
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => action(data));
  }
  return (
    <form onSubmit={submit} className="space-y-6" noValidate aria-busy={pending}>
      {state.error && <Notice tone="error">{state.error}</Notice>}
      <TextField label="Title" name="title" error={f.title} maxLength={90} autoComplete="off" required />
      <TextField label="Web address" name="slug" error={f.slug} maxLength={80} autoComplete="off" spellCheck={false} hint="The part after /journal/. Leave blank to make one from the title." />
      <button type="submit" disabled={pending} className={buttonClass("solid")}>{pending ? "Creating…" : "Create post"}</button>
    </form>
  );
}
