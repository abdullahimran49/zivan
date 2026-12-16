/**
 * "Add sizes" in the product editor: the sizes typed in one box ("6, 7, 8" or one per line) become one
 * option each, copying the piece's other details. Pure, so the reading is tested on its own.
 *
 * Commas, semicolons and new lines separate sizes; spaces do not ("US 7", "18 inch"). Sizes the piece
 * already has (any case) and repeats are left out, and no more than `room` are taken.
 */
export const SIZE_MAX_LENGTH = 40;

export function sizesFrom(text: string, taken: readonly string[], room: number): { sizes: string[]; skipped: string[] } {
  const seen = new Set(taken.map((t) => t.trim().toLowerCase()).filter(Boolean));
  const sizes: string[] = [];
  const skipped: string[] = [];
  for (const raw of text.split(/[,;\n]/)) {
    const size = raw.trim().replace(/\s+/g, " ").slice(0, SIZE_MAX_LENGTH);
    if (!size) continue;
    const key = size.toLowerCase();
    if (seen.has(key) || sizes.length >= Math.max(0, room)) {
      skipped.push(size);
      continue;
    }
    seen.add(key);
    sizes.push(size);
  }
  return { sizes, skipped };
}
