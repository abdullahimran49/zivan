import { formatPKR } from "@/lib/money";

type Point = { key: string; sales: number; orders: number };

const dayLabel = new Intl.DateTimeFormat("en-PK", { day: "numeric", month: "short", timeZone: "UTC" });
const monthLabel = new Intl.DateTimeFormat("en-PK", { month: "short", year: "numeric", timeZone: "UTC" });

export function bucketLabel(key: string) {
  return key.length === 7 ? monthLabel.format(new Date(`${key}-01T00:00:00Z`)) : dayLabel.format(new Date(`${key}T00:00:00Z`));
}

/** Rounds the axis top up to a readable rupee value (1, 2, 2.5 or 5 x a power of ten). */
function niceMax(paisa: number) {
  if (paisa <= 0) return 100_000;
  const rupees = paisa / 100;
  const power = 10 ** Math.floor(Math.log10(rupees));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * power >= rupees)!;
  return Math.max(100_000, Math.round(step * power * 100));
}

/**
 * Sales per day or month as bars: one series in ink, so no legend; the heading names it. Each bar
 * shows its value on hover (and to screen readers through the table view below the chart).
 */
export function SalesChart({ points, title }: { points: Point[]; title: string }) {
  const W = 720;
  const H = 220;
  const pad = { top: 12, right: 8, bottom: 28, left: 8 };
  const max = niceMax(Math.max(...points.map((p) => p.sales), 0));
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const slot = plotW / Math.max(points.length, 1);
  const gap = Math.min(2, slot * 0.2);
  // Bars stay slim when there are few of them (one day would otherwise fill the chart).
  const barW = Math.max(1, Math.min(slot - gap, 40));
  const labelEvery = Math.ceil(points.length / 6);
  const empty = points.every((p) => p.sales === 0);

  return (
    <figure className="mt-4">
      <div className="flex items-baseline justify-between text-xs text-stone">
        <span>{formatPKR(max)}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}. The table below has every value.`} className="mt-1 block h-auto w-full overflow-visible">
        {[0.5, 1].map((f) => (
          <line key={f} x1={pad.left} x2={W - pad.right} y1={pad.top + plotH * (1 - f)} y2={pad.top + plotH * (1 - f)} className="stroke-line" strokeWidth={1} strokeDasharray={f === 1 ? undefined : "2 4"} />
        ))}
        {points.map((p, i) => {
          const h = p.sales > 0 ? Math.max(2, (p.sales / max) * plotH) : 0;
          const x = pad.left + i * slot + (slot - barW) / 2;
          const y = pad.top + plotH - h;
          const r = Math.min(4, barW / 2, h);
          return (
            <g key={p.key} className="group">
              <title>{`${bucketLabel(p.key)}: ${formatPKR(p.sales)}, ${p.orders} ${p.orders === 1 ? "order" : "orders"}`}</title>
              {/* Hit target taller than the bar, so short bars are easy to hover. */}
              <rect x={pad.left + i * slot} y={pad.top} width={slot} height={plotH} className="fill-transparent" />
              {h > 0 && (
                <path
                  d={`M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${y + h} Z`}
                  className="fill-ink transition-opacity duration-300 group-hover:opacity-70"
                />
              )}
              {i % labelEvery === 0 && (
                <text x={x + barW / 2} y={H - 8} textAnchor="middle" className="fill-stone text-[11px]">
                  {bucketLabel(p.key)}
                </text>
              )}
            </g>
          );
        })}
        <line x1={pad.left} x2={W - pad.right} y1={pad.top + plotH} y2={pad.top + plotH} className="stroke-stone" strokeWidth={1} />
      </svg>
      {empty && <figcaption className="mt-2 text-sm text-stone">No sales in this period.</figcaption>}
      <details className="mt-3 text-sm">
        <summary className="inline-flex min-h-11 cursor-pointer items-center underline underline-offset-4">Show as table</summary>
        <div className="mt-2 max-h-80 overflow-auto" tabIndex={0} role="region" aria-label={title}>
          <table className="w-full">
            <caption className="sr-only">{title}</caption>
            <thead>
              <tr className="border-b border-line text-left text-stone">
                <th scope="col" className="py-2 font-normal">{points[0]?.key.length === 7 ? "Month" : "Day"}</th>
                <th scope="col" className="py-2 text-right font-normal">Orders</th>
                <th scope="col" className="py-2 text-right font-normal">Sales</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.key} className="border-b border-line">
                  <th scope="row" className="py-2 text-left font-normal">{bucketLabel(p.key)}</th>
                  <td className="py-2 text-right tabular-nums">{p.orders}</td>
                  <td className="py-2 text-right tabular-nums">{formatPKR(p.sales)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
