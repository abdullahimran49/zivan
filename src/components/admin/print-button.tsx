"use client";

import { Printer } from "lucide-react";
import { buttonClass } from "./form";

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className={buttonClass("solid")}>
      <Printer className="h-4 w-4" aria-hidden strokeWidth={1.5} /> Print
    </button>
  );
}
