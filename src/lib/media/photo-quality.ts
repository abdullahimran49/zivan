import "server-only";
import sharp from "sharp";

/**
 * Photo checks that warn rather than refuse (plan: "A warning appears if a photo is blurry or under
 * 1200 px"). The server already refuses anything under MIN_PHOTO_EDGE; these catch photos that will
 * look soft on a large phone or a computer.
 */
export const PHOTO_QUALITY = {
  /** Shorter side, in pixels, for a sharp photo at the largest size the shop shows. */
  goodEdge: 1200,
  /** Below this sharpness score (see `sharpnessOf`) the photo reads as out of focus. */
  minSharpness: 40,
} as const;

export type PhotoWarning = "small" | "blurry";

/** What to tell staff about a photo, by its shorter side and sharpness score. Pure. */
export function photoWarnings(shortEdge: number, sharpness: number | null): PhotoWarning[] {
  const warnings: PhotoWarning[] = [];
  if (shortEdge < PHOTO_QUALITY.goodEdge) warnings.push("small");
  if (sharpness !== null && sharpness < PHOTO_QUALITY.minSharpness) warnings.push("blurry");
  return warnings;
}

export const WARNING_TEXT: Record<PhotoWarning, string> = {
  small: `It is smaller than ${PHOTO_QUALITY.goodEdge} pixels on its shorter side, so it may look soft on large screens.`,
  blurry: "It looks out of focus. A sharper photo sells better.",
};

/**
 * How sharp a photo is: the variance of its edges (a Laplacian filter) in its sharpest part. The
 * photo is shrunk to 640 px and cut into a 4 × 4 grid; the best tile counts, so a sharp piece on a
 * plain white background is not called blurry for all the empty space around it.
 */
export async function sharpnessOf(input: Buffer): Promise<number> {
  const { data, info } = await sharp(input, { limitInputPixels: 60_000_000 })
    .rotate()
    .resize({ width: 640, height: 640, fit: "inside", withoutEnlargement: true })
    .greyscale()
    .convolve({ width: 3, height: 3, kernel: [0, 1, 0, 1, -4, 1, 0, 1, 0], offset: 128 })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const grid = 4;
  let best = 0;
  for (let ty = 0; ty < grid; ty++) {
    for (let tx = 0; tx < grid; tx++) {
      const x0 = Math.floor((tx * width) / grid), x1 = Math.floor(((tx + 1) * width) / grid);
      const y0 = Math.floor((ty * height) / grid), y1 = Math.floor(((ty + 1) * height) / grid);
      let n = 0, sum = 0, sumSq = 0;
      for (let y = Math.max(1, y0); y < Math.min(height - 1, y1); y++) {
        for (let x = Math.max(1, x0); x < Math.min(width - 1, x1); x++) {
          const v = data[(y * width + x) * channels] - 128;
          n++;
          sum += v;
          sumSq += v * v;
        }
      }
      if (n > 0) best = Math.max(best, sumSq / n - (sum / n) ** 2);
    }
  }
  return Math.round(best);
}
