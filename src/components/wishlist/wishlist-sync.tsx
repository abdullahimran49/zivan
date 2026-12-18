"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { fromAccount } from "@/lib/wishlist";
import { clearDeviceWishlist, readSyncedSnapshot, readWishlist, replaceWishlistFromAccount, useWishlist, useWishlistReady } from "./wishlist-store";

const HINT = "zv_signed_in";
const SYNCED = "zivan-wishlist-account";

const signedIn = () => document.cookie.split("; ").some((c) => c === `${HINT}=1`);

/** When this device last reached the server while signed in: once a day the session is slid there. */
const TOUCHED = "zivan-session-touched";
const TOUCH_EVERY_MS = 20 * 3_600_000;
function touchDue() {
  try {
    return Date.now() - Number(window.localStorage.getItem(TOUCHED) ?? 0) > TOUCH_EVERY_MS;
  } catch {
    return false;
  }
}
function touched() {
  try {
    window.localStorage.setItem(TOUCHED, String(Date.now()));
  } catch {
    // storage blocked
  }
}

function flag(value?: boolean) {
  try {
    if (value === undefined) return window.localStorage.getItem(SYNCED) === "1";
    if (value) window.localStorage.setItem(SYNCED, "1");
    else window.localStorage.removeItem(SYNCED);
  } catch {
    // storage blocked
  }
  return false;
}

/**
 * Keeps the wishlist on the shopper's account while they are signed in: merges once per page load,
 * then again a moment after each change, and at least once a day (which also keeps the session's
 * cookie in step with the server). Signed out (no hint cookie), it does nothing, except to
 * clear a list that came from an account, so the next person on this device does not see it.
 */
export function WishlistSync() {
  const list = useWishlist();
  const ready = useWishlistReady();
  // Signing in or out moves to another page without reloading this header, so look again on every page.
  const pathname = usePathname();
  const lastSent = useRef<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!ready) return;
    if (!signedIn()) {
      if (flag()) {
        flag(false);
        clearDeviceWishlist();
      }
      return;
    }
    // Only what changed here since the last sync: before the first one, everything here is added.
    const here = list.items.map((i) => i.productId);
    const snapshot = readSyncedSnapshot();
    const ids = snapshot ? here.filter((id) => !snapshot.includes(id)) : here;
    const removed = snapshot ? snapshot.filter((id) => !here.includes(id)) : [];
    const key = JSON.stringify([here, snapshot]);
    // Nothing new to send, unless a day has passed: then an empty sync keeps the session going.
    if (key === lastSent.current && !touchDue()) return;
    window.clearTimeout(timer.current);
    // The first sync of the page goes at once; later ones wait for a burst of taps to settle.
    timer.current = window.setTimeout(
      async () => {
        lastSent.current = key;
        try {
          const response = await fetch("/api/wishlist/sync", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ids, removed }),
            cache: "no-store",
          });
          if (response.status === 401) {
            // The session ended (signed out elsewhere, or expired): this browser is signed out.
            document.cookie = `${HINT}=; Max-Age=0; Path=/; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
            lastSent.current = null;
            if (flag()) {
              flag(false);
              clearDeviceWishlist();
            }
            return;
          }
          if (!response.ok) return;
          touched();
          const data = (await response.json()) as { items: { productId: string; addedAt: number }[] };
          // Signed out while this was on its way: the account's list must not come back to the device.
          if (!signedIn()) {
            lastSent.current = null;
            return;
          }
          const account = fromAccount(data.items);
          const accountIds = account.items.map((i) => i.productId);
          flag(true);
          // Taps made while the sync was on its way are kept on top of the account's list; the
          // next sync sends them (they differ from the account's list, now the snapshot).
          const now = readWishlist();
          const nowIds = now.items.map((i) => i.productId);
          const addedSince = now.items.filter((i) => !here.includes(i.productId));
          const removedSince = here.filter((id) => !nowIds.includes(id));
          const list = fromAccount([...addedSince, ...account.items.filter((i) => !removedSince.includes(i.productId) && !addedSince.some((a) => a.productId === i.productId))].sort((a, b) => b.addedAt - a.addedAt));
          lastSent.current = addedSince.length || removedSince.length ? "pending" : JSON.stringify([accountIds, accountIds]);
          replaceWishlistFromAccount(list, accountIds);
        } catch {
          lastSent.current = null; // offline: try again on the next change
        }
      },
      lastSent.current === null ? 0 : 1200,
    );
    return () => window.clearTimeout(timer.current);
  }, [list, ready, pathname]);

  return null;
}
