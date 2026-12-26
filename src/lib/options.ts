/**
 * What a shopper chooses between when a piece comes in more than one option: its size, its colour, or
 * both. Pure, so the product page, the assistant's cards, the bag and orders all name an option the
 * same way.
 */
export type OptionRow = { size: string | null; colour: string | null };

export type OptionText = {
  /** On the button: "8", "Gold", "8, Gold". */
  short: string;
  /** Everywhere else, and frozen on the order: "Size 8", "Gold", "Size 8, Gold". */
  full: string;
};

const tidy = (v: string | null) => v?.trim() || null;

/**
 * One entry per option, in the same order; null for all of them when there is nothing to choose. The
 * colour is named only when it tells options apart (or when it is all an option has).
 */
export function optionTexts(rows: OptionRow[]): (OptionText | null)[] {
  const colours = rows.map((r) => tidy(r.colour));
  const coloursDiffer = new Set(colours).size > 1;
  const texts = rows.map((r, i) => {
    const size = tidy(r.size);
    const colour = coloursDiffer || !size ? colours[i] : null;
    if (!size && !colour) return null;
    return { short: [size, colour].filter(Boolean).join(", "), full: [size && `Size ${size}`, colour].filter(Boolean).join(", ") };
  });
  return texts.filter(Boolean).length > 1 ? texts : rows.map(() => null);
}

export type OptionName = "Ring size" | "Size" | "Colour" | "Size and colour";

/** What the choice is called on the page. */
export function optionName(rows: OptionRow[], isRing: boolean): OptionName {
  const sized = rows.some((r) => tidy(r.size));
  const coloursDiffer = new Set(rows.map((r) => tidy(r.colour))).size > 1;
  if (!sized) return "Colour";
  if (coloursDiffer) return "Size and colour";
  return isRing ? "Ring size" : "Size";
}

/**
 * The option whose price a piece shows. When every option costs the same, the usual one; otherwise the
 * cheapest that can be bought now, shown as "From Rs …".
 */
export function shownOption<V extends { priceMinor: number; stock: number; isDefault: boolean }>(options: V[]): { option: V | undefined; from: boolean } {
  const usual = options.find((v) => v.isDefault) ?? options[0];
  if (new Set(options.map((v) => v.priceMinor)).size <= 1) return { option: usual, from: false };
  const buyable = options.filter((v) => v.stock > 0);
  const pool = buyable.length ? buyable : options;
  const option = pool.reduce((low, v) => (v.priceMinor < low.priceMinor ? v : low));
  return { option, from: pool.some((v) => v.priceMinor !== option.priceMinor) };
}
