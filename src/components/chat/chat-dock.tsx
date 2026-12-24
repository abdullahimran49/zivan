"use client";

import { usePathname } from "next/navigation";
import { useSyncExternalStore, type ReactNode } from "react";
import { isPiecePath } from "@/lib/contact";

/** Where floating chat buttons would get in the way of finishing a purchase or reading an order. */
const HIDDEN = [/^\/checkout(\/|$)/, /^\/order\//, /^\/bag\/restore\//];

const noChanges = () => () => {};

/**
 * The bottom corner of every shop page, where the chat buttons (WhatsApp, Ask ZIVAN) stack. On a
 * product page on phones it sits above the sticky "Add to bag" bar. Not on checkout or order pages.
 *
 * Drawn in the browser only. A shopper on a slow phone can move to another page before this part has
 * hydrated, and React keeps the server's attributes when they differ: the WhatsApp link would keep
 * the last page's message, and the buttons could cover the bar.
 */
export function ChatDock({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const inBrowser = useSyncExternalStore(noChanges, () => true, () => false);
  if (!inBrowser || HIDDEN.some((r) => r.test(pathname))) return null;
  return (
    <div
      className={`pointer-events-none fixed right-4 z-30 flex flex-col items-end gap-3 *:pointer-events-auto sm:right-6 lg:bottom-8 print:hidden ${
        isPiecePath(pathname) ? "bottom-24" : "bottom-[calc(1rem+env(safe-area-inset-bottom))]"
      }`}
    >
      {children}
    </div>
  );
}
