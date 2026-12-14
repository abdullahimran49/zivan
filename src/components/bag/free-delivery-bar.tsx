import { formatPKR } from "@/lib/money";

/**
 * How far the bag is from free delivery: a line of text (what screen readers hear) and a thin
 * gold bar that fills as the subtotal grows. Nothing when free delivery is switched off.
 */
export function FreeDeliveryBar({ subtotalMinor, thresholdMinor, className = "" }: { subtotalMinor: number; thresholdMinor: number; className?: string }) {
  if (thresholdMinor <= 0) return null;
  const toFree = Math.max(0, thresholdMinor - subtotalMinor);
  const filled = Math.min(100, Math.round((subtotalMinor / thresholdMinor) * 100));
  return (
    <div className={className}>
      <p className="text-sm text-ink">{toFree === 0 ? "Your order delivers free." : `Add ${formatPKR(toFree)} more for free delivery.`}</p>
      <div className="mt-2 h-1 bg-line" aria-hidden>
        <div className="h-1 bg-gold transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${filled}%` }} />
      </div>
    </div>
  );
}
