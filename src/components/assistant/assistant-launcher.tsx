"use client";

import { usePathname } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { openAssistant, useAssistant } from "./assistant-store";

/** Where a floating chat button would get in the way of finishing a purchase or reading an order. */
const HIDDEN = [/^\/checkout(\/|$)/, /^\/order\//, /^\/bag\/restore\//];

/**
 * The always-there way into the shopping assistant: a round chat button in the bottom corner of
 * every shop page. On a product page on phones it sits above the sticky "Add to bag" bar. Hidden
 * while the panel is open, and on checkout and order pages.
 */
export function AssistantLauncher() {
  const pathname = usePathname();
  const { open } = useAssistant();
  if (open || HIDDEN.some((r) => r.test(pathname))) return null;
  // Product pages are /<line>/<category>/<piece>.
  const productPage = pathname.split("/").filter(Boolean).length === 3;

  return (
    <button
      type="button"
      onClick={() => openAssistant()}
      aria-haspopup="dialog"
      aria-label="Ask ZIVAN, the shopping assistant"
      className={`fixed right-4 z-30 flex h-14 items-center gap-2 rounded-full bg-ink pl-4 pr-4 text-paper shadow-lg shadow-ink/20 transition-colors duration-300 animate-fade-in hover:bg-ink-soft sm:right-6 sm:pr-5 lg:bottom-8 ${
        productPage ? "bottom-24" : "bottom-[calc(1rem+env(safe-area-inset-bottom))]"
      }`}
    >
      <span className="relative flex h-6 w-6 items-center justify-center">
        <MessageCircle className="h-6 w-6" strokeWidth={1.5} aria-hidden />
        <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-gold ring-2 ring-ink" aria-hidden />
      </span>
      <span className="label hidden sm:inline">Ask ZIVAN</span>
    </button>
  );
}
