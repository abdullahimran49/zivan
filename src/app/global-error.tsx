"use client";

import { ShopErrorPanel } from "@/components/site/error-panel";
import { fontClasses } from "./fonts";
import "./globals.css";

/** Replaces the whole document when the root layout itself fails, so it brings its own html, fonts and styles. */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en" className={fontClasses}>
      <body className="flex min-h-dvh flex-col">
        <title>Something went wrong | ZIVAN</title>
        <main id="main" className="flex flex-1 flex-col">
          <ShopErrorPanel error={error} retry={retry} />
        </main>
      </body>
    </html>
  );
}
