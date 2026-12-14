import type { JewelShape, Line } from "@/lib/catalog-types";

/**
 * Stand-in for product photography in design mockups. A fine line drawing on the line's
 * backdrop: cool ivory for Silver, warm sand for Fashion. Replaced by real photos from R2.
 */
export function JewelPlaceholder({
  shape,
  line,
  worn = false,
  className = "",
  label,
}: {
  shape: JewelShape;
  line: Line;
  worn?: boolean;
  className?: string;
  label: string;
}) {
  const bg = line === "silver" ? (worn ? "bg-mist" : "bg-ivory") : worn ? "bg-sand-deep" : "bg-sand";
  const stroke = line === "silver" ? "var(--color-steel)" : "var(--color-gold)";

  // Callers may position it absolutely (e.g. stacked packshot and worn shot); otherwise it is the
  // positioning context for the "Worn shot" label. Never both: `relative` would override `absolute`.
  const position = /(^|\s)(absolute|fixed)(\s|$)/.test(className) ? "" : "relative";

  return (
    <div role="img" aria-label={label} className={`${position} flex items-center justify-center overflow-hidden ${bg} ${className}`}>
      <svg viewBox="0 0 120 120" className={worn ? "h-[62%] w-[62%] opacity-80" : "h-[46%] w-[46%]"} fill="none" stroke={stroke} strokeWidth="1.1" strokeLinecap="round">
        {shape === "ring" && (
          <>
            <ellipse cx="60" cy="70" rx="30" ry="30" />
            <ellipse cx="60" cy="70" rx="24" ry="24" />
            <path d="M52 38 L60 28 L68 38 Z" />
          </>
        )}
        {shape === "earring" && (
          <>
            <circle cx="42" cy="30" r="5" />
            <path d="M42 35 V50" />
            <path d="M42 50 C30 62 30 80 42 90 C54 80 54 62 42 50 Z" />
            <circle cx="78" cy="30" r="5" />
            <path d="M78 35 V50" />
            <path d="M78 50 C66 62 66 80 78 90 C90 80 90 62 78 50 Z" />
          </>
        )}
        {shape === "necklace" && (
          <>
            <path d="M22 22 C24 70 96 70 98 22" />
            <path d="M28 22 C32 62 88 62 92 22" opacity="0.6" />
            <path d="M60 60 V68" />
            <path d="M52 68 L60 82 L68 68 Z" />
          </>
        )}
        {shape === "bracelet" && (
          <>
            <ellipse cx="60" cy="60" rx="38" ry="22" />
            <ellipse cx="60" cy="60" rx="31" ry="16" />
          </>
        )}
        {shape === "anklet" && (
          <>
            <path d="M18 50 C30 80 90 80 102 50" />
            {[30, 45, 60, 75, 90].map((x) => (
              <circle key={x} cx={x} cy={x === 60 ? 74 : x === 45 || x === 75 ? 71 : 63} r="3" />
            ))}
          </>
        )}
        {shape === "set" && (
          <>
            <path d="M24 20 C26 58 94 58 96 20" />
            <path d="M54 56 L60 66 L66 56 Z" />
            <ellipse cx="40" cy="88" rx="12" ry="12" />
            <circle cx="80" cy="82" r="4" />
            <path d="M80 86 C72 94 72 104 80 110 C88 104 88 94 80 86 Z" />
          </>
        )}
      </svg>
      {worn && (
        <span className="label absolute bottom-3 left-3 text-[0.6rem] text-ink/70">Worn shot</span>
      )}
    </div>
  );
}
