"use client";

import { useCallback, useSyncExternalStore } from "react";
import { emptyBag, parseBag, type Bag } from "@/lib/bag";

/**
 * The bag lives in localStorage so it survives reloads, and stays in step across open tabs
 * through the `storage` event. Read with `useBag()`; change with `updateBag()`.
 */
const KEY = "zivan-bag";
const CART_KEY = "zivan-cart-id";
const CHANGE = "zivan-bag-change";

let cachedRaw: string | null = null;
let cachedBag: Bag = emptyBag;

function read(): Bag {
  const raw = window.localStorage.getItem(KEY);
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
  window.localStorage.setItem(KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(CHANGE));
}

export function clearBag() {
  window.localStorage.removeItem(KEY);
  window.localStorage.removeItem(CART_KEY);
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

/** A random id for this browser's checkout, used to hold stock while the shopper checks out. */
export function useCartId() {
  return useCallback(() => {
    let id = window.localStorage.getItem(CART_KEY);
    if (!id) {
      id = crypto.randomUUID();
      window.localStorage.setItem(CART_KEY, id);
    }
    return id;
  }, []);
}
