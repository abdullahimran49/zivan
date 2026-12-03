/**
 * The shopping bag, kept in the shopper's browser (no account needed). Each line remembers what
 * the shopper saw when they added it, for an instant display; prices and stock are always
 * re-read from the database on the bag page and again when the order is placed.
 */
import type { JewelShape, Line } from "./catalog-types";

/** Most units of one variant a single order may hold. Protects stock from one bag hoarding it. */
export const MAX_PER_LINE = 5;

export type BagSnapshot = {
  productId: string;
  name: string;
  href: string;
  line: Line;
  shape: JewelShape;
  /** e.g. "Size 8"; null for one-size pieces. */
  variantLabel: string | null;
  priceMinor: number;
  /** First photo's key, when the piece has photos. Read back from storage, so checked by parseBag. */
  photo?: string;
};

export type BagLine = { variantId: string; quantity: number; snapshot: BagSnapshot };

export type Bag = { lines: BagLine[] };

export const emptyBag: Bag = { lines: [] };

const clamp = (n: number, max: number) => Math.max(0, Math.min(Math.floor(n), max, MAX_PER_LINE));

/** Adds units of a variant, merging with an existing line. `available` caps the total. */
export function addToBag(bag: Bag, line: BagLine, available: number): Bag {
  const existing = bag.lines.find((l) => l.variantId === line.variantId);
  const quantity = clamp((existing?.quantity ?? 0) + line.quantity, available);
  if (quantity === 0) return bag;
  if (existing) {
    return { lines: bag.lines.map((l) => (l.variantId === line.variantId ? { ...line, quantity } : l)) };
  }
  return { lines: [...bag.lines, { ...line, quantity }] };
}

/** Sets a line's quantity; 0 removes it. */
export function setQuantity(bag: Bag, variantId: string, quantity: number, available = MAX_PER_LINE): Bag {
  const q = clamp(quantity, available);
  if (q === 0) return removeFromBag(bag, variantId);
  return { lines: bag.lines.map((l) => (l.variantId === variantId ? { ...l, quantity: q } : l)) };
}

export function removeFromBag(bag: Bag, variantId: string): Bag {
  return { lines: bag.lines.filter((l) => l.variantId !== variantId) };
}

export const itemCount = (bag: Bag) => bag.lines.reduce((n, l) => n + l.quantity, 0);

/** Reads a stored bag defensively: anything malformed is dropped rather than trusted. */
const PHOTO_KEY = /^products\/[a-z0-9]+\/[a-z0-9]+$/;

export function parseBag(raw: string | null): Bag {
  if (!raw) return emptyBag;
  try {
    const data = JSON.parse(raw) as { lines?: unknown };
    if (!Array.isArray(data.lines)) return emptyBag;
    const lines = data.lines.filter(
      (l): l is BagLine =>
        typeof l === "object" &&
        l !== null &&
        typeof (l as BagLine).variantId === "string" &&
        Number.isInteger((l as BagLine).quantity) &&
        (l as BagLine).quantity > 0 &&
        typeof (l as BagLine).snapshot?.name === "string" &&
        Number.isInteger((l as BagLine).snapshot?.priceMinor),
    );
    return {
      lines: lines.map((l) => ({
        ...l,
        quantity: Math.min(l.quantity, MAX_PER_LINE),
        // Storage can be edited by hand: keep a photo key only if it looks like one we made.
        snapshot: { ...l.snapshot, photo: typeof l.snapshot.photo === "string" && PHOTO_KEY.test(l.snapshot.photo) ? l.snapshot.photo : undefined },
      })),
    };
  } catch {
    return emptyBag;
  }
}

/** Delivery charge: free at or above the threshold, otherwise the flat fee. Empty bags cost nothing. */
export function deliveryFor(subtotalMinor: number, settings: { deliveryFeeMinor: number; freeShippingThresholdMinor: number }) {
  if (subtotalMinor <= 0) return 0;
  return subtotalMinor >= settings.freeShippingThresholdMinor ? 0 : settings.deliveryFeeMinor;
}
