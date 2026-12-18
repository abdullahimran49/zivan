"use client";

import { useActionState } from "react";
import { publishHomeAction, type HomeStepState } from "@/app/admin/(dashboard)/homepage/actions";
import { pageStepAction, type PageStepState } from "@/app/admin/(dashboard)/pages/actions";
import { SubmitButton } from "./form";

/**
 * Publish, from the preview: it sends the version this preview drew, so what goes live is what was
 * checked. A newer save by anyone in the meantime is refused, and the preview is opened again.
 */
export function PreviewPublish({ version, slug }: { version: string; slug?: string }) {
  const [state, action] = useActionState<HomeStepState | PageStepState, FormData>(slug ? pageStepAction : publishHomeAction, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      {slug && <input type="hidden" name="slug" value={slug} />}
      <input type="hidden" name="version" value={version} />
      {slug && <input type="hidden" name="op" value="publish" />}
      <SubmitButton pendingLabel="Publishing…">Publish</SubmitButton>
      {state.error && (
        <p role="alert" className="w-full text-sm text-alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
