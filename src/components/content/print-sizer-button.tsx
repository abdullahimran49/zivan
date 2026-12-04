"use client";

import { Printer } from "lucide-react";

export function PrintSizerButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="label inline-flex min-h-12 items-center justify-center gap-2 border border-ink px-8 text-ink transition-colors duration-300 hover:bg-ink hover:text-paper"
    >
      <Printer className="h-4 w-4" aria-hidden strokeWidth={1.5} /> Print the ring sizer
    </button>
  );
}
