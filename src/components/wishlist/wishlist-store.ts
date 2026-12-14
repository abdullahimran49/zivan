"use client";

import { useSyncExternalStore } from "react";
import { emptyWishlist, parseWishlist, type Wishlist } from "@/lib/wishlist";

/**
 * The wishlist lives in localStorage, like the bag: it survives reloads and stays in step across
 * open tabs through the `storage` event. Where storage is blocked it is kept in memory for the
 * current page view instead of failing.
 */
const KEY = "zivan-wishlist";
const CHANGE = "zivan-wishlist-change";

let memory: string | null = null;

function getRaw(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return memory;
  }
}

function setRaw(value: string) {
  memory = value;
  try {
    window.localStorage.setItem(KEY, value);
  } catch {
    // blocked or full: the memory copy stands in
  }
}

let cachedRaw: string | null = null;
let cached: Wishlist = emptyWishlist;

function read(): Wishlist {
  const raw = getRaw();
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = parseWishlist(raw);
  }
  return cached;
}

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY || e.key === null) onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(CHANGE, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CHANGE, onChange);
  };
}

export function updateWishlist(change: (list: Wishlist) => Wishlist) {
  setRaw(JSON.stringify(change(read())));
  window.dispatchEvent(new Event(CHANGE));
}

/** The wishlist, or an empty one during server rendering and hydration. */
export function useWishlist(): Wishlist {
  return useSyncExternalStore(subscribe, read, () => emptyWishlist);
}

/** True once the wishlist has been read from this browser. */
export function useWishlistReady(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

const ANNOUNCE = "zivan-wishlist-announce";

/** Says a change out loud through the page's one wishlist status line (see WishlistAnnouncer). */
export function announceWishlist(message: string) {
  window.dispatchEvent(new CustomEvent(ANNOUNCE, { detail: message }));
}

/** Subscribes to wishlist announcements; returns the unsubscribe function. */
export function onWishlistAnnouncement(listener: (message: string) => void) {
  const handler = (e: Event) => listener(String((e as CustomEvent).detail ?? ""));
  window.addEventListener(ANNOUNCE, handler);
  return () => window.removeEventListener(ANNOUNCE, handler);
}
