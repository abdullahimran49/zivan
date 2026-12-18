"use client";

import { useSyncExternalStore } from "react";
import { emptyWishlist, isProductId, MAX_WISHLIST, parseWishlist, type Wishlist } from "@/lib/wishlist";

/**
 * The wishlist lives in localStorage, like the bag: it survives reloads and stays in step across
 * open tabs through the `storage` event. Where storage is blocked it is kept in memory for the
 * current page view instead of failing.
 */
const KEY = "zivan-wishlist";
const CHANGE = "zivan-wishlist-change";

let memory: string | null = null;
/** Set once a write to storage failed (full, or blocked): from then on the memory copy is the list. */
let inMemory = false;

function getRaw(): string | null {
  if (inMemory) return memory;
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    inMemory = true;
    return memory;
  }
}

function setRaw(value: string) {
  memory = value;
  try {
    window.localStorage.setItem(KEY, value);
  } catch {
    // Full or blocked: storage may still return the old list, so reads use the memory copy now.
    inMemory = true;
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

/**
 * The account's list as this device last saw it (after its last sync), or null before the first
 * sync. What changed on the device since then is what the next sync sends: added and removed
 * pieces, so a piece removed on another device is not put back by this one.
 */
const SYNCED_KEY = "zivan-wishlist-synced";

export function readSyncedSnapshot(): string[] | null {
  try {
    const raw = window.localStorage.getItem(SYNCED_KEY);
    if (raw === null) return null;
    const ids = JSON.parse(raw);
    return Array.isArray(ids) ? ids.filter(isProductId).slice(0, MAX_WISHLIST) : null;
  } catch {
    return null;
  }
}

function writeSyncedSnapshot(ids: string[] | null) {
  try {
    if (ids === null) window.localStorage.removeItem(SYNCED_KEY);
    else window.localStorage.setItem(SYNCED_KEY, JSON.stringify(ids));
  } catch {
    // blocked: the next sync merges everything again, which only ever adds
  }
}

/** This device's list right now (outside React, for the sync's reply). */
export const readWishlist = () => read();

/**
 * Puts a list on this device after a sync, and remembers the account's list (`accountIds`) as the
 * last one seen. They differ when the shopper changed something while the sync was on its way.
 */
export function replaceWishlistFromAccount(list: Wishlist, accountIds = list.items.map((i) => i.productId)) {
  writeSyncedSnapshot(accountIds);
  setRaw(JSON.stringify(list));
  window.dispatchEvent(new Event(CHANGE));
}

/** Empties this device's list (after signing out, so the next person on it does not see it). */
export function clearDeviceWishlist() {
  writeSyncedSnapshot(null);
  setRaw(JSON.stringify(emptyWishlist));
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
