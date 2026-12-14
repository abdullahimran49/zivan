"use client";

import Link from "next/link";
import { useEffect } from "react";
import { buttonClass } from "@/components/admin/button-class";
import { errorReference } from "@/components/site/error-panel";

/**
 * A staff page that fails keeps the dashboard menu. Nothing was saved by the failed page itself;
 * a form that was submitted shows its own message instead.
 */
export default function AdminError({ error, retry }: { error: unknown; retry: () => void }) {
  const reference = errorReference(error);
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="max-w-md py-10" role="alert">
      <title>Something went wrong | ZIVAN staff</title>
      <h1 className="font-display text-3xl">This page did not load</h1>
      <p className="mt-3 text-sm text-stone">Try again in a moment. If it keeps happening, send the reference below to whoever looks after the site.</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" onClick={() => retry()} className={buttonClass("solid")}>Try again</button>
        <Link href="/admin" className={buttonClass("outline")}>Back to the dashboard</Link>
      </div>
      {reference && <p className="mt-6 text-xs text-stone">Reference: {reference}</p>}
    </div>
  );
}
