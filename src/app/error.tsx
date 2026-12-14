"use client";

import Link from "next/link";
import { Wordmark } from "@/components/brand/logo";
import { ShopErrorPanel } from "@/components/site/error-panel";

/** Catches failures in a section's own layout (the shop header, the staff layout), which their error pages cannot. */
export default function RootError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <>
      <title>Something went wrong | ZIVAN</title>
      <header className="border-b border-line">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-center px-4 md:h-20">
          <Link href="/" aria-label="ZIVAN home">
            <Wordmark className="w-[104px] md:w-[132px]" />
          </Link>
        </div>
      </header>
      <main id="main" className="flex flex-1 flex-col">
        <ShopErrorPanel error={error} retry={retry} />
      </main>
    </>
  );
}
