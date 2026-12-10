"use client";

import Link from "next/link";
import { useActionState } from "react";
import { verifyLinkAction } from "@/app/(shop)/account/actions";

export function VerifyButton({ token, next }: { token: string; next: string }) {
  const [state, action, pending] = useActionState<{ error?: string }, FormData>(async (_prev, form) => verifyLinkAction(form), {});
  return (
    <form action={action} className="mt-8 space-y-6">
      {state.error ? (
        <>
          <p role="alert" className="border border-alert px-4 py-3 text-sm text-alert">{state.error}</p>
          <Link href="/account/sign-in" className="label flex min-h-13 w-full items-center justify-center border border-ink px-8 text-ink transition-colors duration-300 hover:bg-ink hover:text-paper">
            Send a new code
          </Link>
        </>
      ) : (
        <>
          <p className="text-sm leading-relaxed text-stone">Press the button to finish signing in on this device.</p>
          <input type="hidden" name="token" value={token} />
          <input type="hidden" name="next" value={next} />
          <button type="submit" disabled={pending} className="label flex min-h-13 w-full items-center justify-center bg-ink px-8 text-paper transition-colors hover:bg-ink-soft disabled:cursor-not-allowed disabled:bg-mist disabled:text-stone">
            {pending ? "Signing in…" : "Sign in"}
          </button>
        </>
      )}
    </form>
  );
}
