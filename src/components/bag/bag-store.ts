"use client";

import { useCallback, useSyncExternalStore } from "react";
import { emptyBag, parseBag, type Bag } from "@/lib/bag";

/**
 * The bag lives in localStorage so it survives reloads, and stays in step across open tabs
 * through the `storage` event. Read with `useBag()`; change with `updateBag()`.
 * Where storage is blocked (some private modes, strict cookie settings) the bag still works for the
 * current page view, kept in memory, instead of crashing the site.
 */
const KEY = "zivan-bag";
const CART_KEY = "zivan-cart-id";
const CHANGE = "zivan-bag-change";

/** Values storage refused (full, or blocked). They win over storage, which may still hold the old ones. */
const memory = new Map<string, string>();

function getItem(key: string): string | null {
  const kept = memory.get(key);
  if (kept !== undefined) return kept;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function setItem(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
    memory.delete(key);
  } catch {
    memory.set(key, value);
  }
}

function removeItem(key: string) {
  memory.delete(key);
  try {
    window.localStorage.removeItem(key);
  } catch {
    // blocked: the memory copy is already gone
  }
}

let cachedRaw: string | null = null;
let cachedBag: Bag = emptyBag;

function read(): Bag {
  const raw = getItem(KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedBag = parseBag(raw);
  }
  return cachedBag;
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

export function updateBag(change: (bag: Bag) => Bag) {
  const next = change(read());
  setItem(KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(CHANGE));
}

export function clearBag() {
  removeItem(KEY);
  removeItem(CART_KEY);
  window.dispatchEvent(new Event(CHANGE));
}

/** The bag, or the empty bag during server rendering and hydration. */
export function useBag(): Bag {
  return useSyncExternalStore(subscribe, read, () => emptyBag);
}

/** True once the bag has been read from this browser (false during server rendering). */
export function useBagReady(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

function newId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // randomUUID needs a secure context; fall back to getRandomValues in the same UUID v4 shape.
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** A random id for this browser's checkout, used to hold stock while the shopper checks out. */
export function useCartId() {
  return useCallback(() => {
    let id = getItem(CART_KEY);
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
      id = newId();
      setItem(CART_KEY, id);
    }
    return id;
  }, []);
}

// ─── The slide-out bag ───────────────────────────────────────────────────────

/** What the slide-out bag shows: closed, open, or open just after a piece was added (its name). */
type DrawerState = { open: false } | { open: true; added: string | null };
const closed: DrawerState = { open: false };
let drawer: DrawerState = closed;
const drawerListeners = new Set<() => void>();
const setDrawer = (next: DrawerState) => {
  drawer = next;
  drawerListeners.forEach((l) => l());
};

/** Opens the slide-out bag; `added` names the piece just added, for the line at its top. */
export const openBagDrawer = (added: string | null = null) => setDrawer({ open: true, added });
export const closeBagDrawer = () => setDrawer(closed);

export function useBagDrawer(): DrawerState {
  return useSyncExternalStore(
    (l) => {
      drawerListeners.add(l);
      return () => drawerListeners.delete(l);
    },
    () => drawer,
    // The server always sends it closed. React must start from that even when an early tap has already
    // opened it, or the page it was sent does not match and is drawn again (React error 418).
    () => closed,
  );
}
