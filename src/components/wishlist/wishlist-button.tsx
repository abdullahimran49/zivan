"use client";

import { useEffect, useState } from "react";
import { Heart } from "lucide-react";
import { isSaved, toggleSaved } from "@/lib/wishlist";
import { announceWishlist, onWishlistAnnouncement, updateWishlist, useWishlist } from "./wishlist-store";

/**
 * The heart on product cards and product pages. A toggle button (aria-pressed) with a fixed name,
 * so screen readers announce "pressed" or "not pressed"; the page's one WishlistAnnouncer confirms
 * the change in words.
 */
export function WishlistButton({ productId, name, className = "", iconClassName = "h-[18px] w-[18px]" }: { productId: string; name: string; className?: string; iconClassName?: string }) {
  const saved = isSaved(useWishlist(), productId);
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={`Save ${name} to wishlist`}
      onClick={() => {
        updateWishlist((list) => toggleSaved(list, productId));
        announceWishlist(saved ? `Removed ${name} from your wishlist` : `Saved ${name} to your wishlist`);
      }}
      className={`flex items-center justify-center text-ink transition-colors hover:text-stone ${className}`}
    >
      <Heart className={`${iconClassName} transition-colors duration-300 ${saved ? "fill-ink" : "fill-transparent"}`} strokeWidth={1.25} aria-hidden />
    </button>
  );
}

/** The one polite status line for wishlist changes, rendered once in the header. */
export function WishlistAnnouncer() {
  const [message, setMessage] = useState("");
  useEffect(() => onWishlistAnnouncement(setMessage), []);
  return (
    <span role="status" className="sr-only">
      {message}
    </span>
  );
}
