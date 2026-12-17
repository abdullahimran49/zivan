import type { Metadata } from "next";
import Link from "next/link";
import { Wordmark } from "@/components/brand/logo";
import { NotFoundMessage } from "@/components/site/not-found-message";

export const metadata: Metadata = {
  title: "Page not found",
};

/** For addresses outside the shop's pages (it brings its own small header). The shop has its own: (shop)/not-found.tsx. */
export default function NotFound() {
  return (
    <>
      <header className="border-b border-line">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-center px-4 md:h-20">
          <Link href="/" aria-label="ZIVAN home">
            <Wordmark className="w-[104px] md:w-[132px]" />
          </Link>
        </div>
      </header>
      <main id="main" className="flex flex-1 items-center bg-ivory">
        <NotFoundMessage />
      </main>
    </>
  );
}
