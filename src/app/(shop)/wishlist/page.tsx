import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { WishlistView } from "@/components/wishlist/wishlist-view";

export const metadata: Metadata = {
  title: "Wishlist",
  description: "Pieces you have saved at ZIVAN.",
  robots: { index: false, follow: true },
};

/** The list itself is in the shopper's browser, so the page is a static shell the view fills in. */
export default function WishlistPage() {
  return (
    <div className="pb-20 md:pb-28">
      <div className="border-b border-line bg-ivory">
        <div className="mx-auto max-w-[1440px] px-4 pb-8 pt-6 md:px-10 md:pb-12 md:pt-8">
          <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Wishlist" }]} />
          <h1 className="mt-8 font-display text-4xl font-light text-ink md:mt-12 md:text-6xl">Wishlist</h1>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-stone md:text-base">Pieces you have saved, with today’s price and stock. Your wishlist is kept on this device; <Link href="/account/sign-in?next=/wishlist" className="text-ink underline underline-offset-4">sign in</Link> to have it on all of them.</p>
        </div>
      </div>
      <div className="mx-auto max-w-[1440px] px-4 pt-8 md:px-10 md:pt-12">
        <WishlistView />
      </div>
    </div>
  );
}
