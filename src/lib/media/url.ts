/**
 * Product photo URLs. Each upload is stored as three WebP widths under one key:
 * <key>-480.webp, <key>-960.webp, <key>-1600.webp. In production NEXT_PUBLIC_MEDIA_URL is the R2
 * bucket's public address; in development photos are served by /media from the .uploads folder.
 */
export const PHOTO_WIDTHS = [480, 960, 1600] as const;
export type PhotoWidth = (typeof PHOTO_WIDTHS)[number];

const base = () => (process.env.NEXT_PUBLIC_MEDIA_URL ?? "/media").replace(/\/+$/, "");

export const photoUrl = (key: string, width: PhotoWidth) => `${base()}/${key}-${width}.webp`;

/** srcSet for an <img>, smallest first. */
export const photoSrcSet = (key: string) => PHOTO_WIDTHS.map((w) => `${photoUrl(key, w)} ${w}w`).join(", ");

/** A product video's file; its poster frame is photoUrl(key, width). */
export const videoUrl = (key: string) => `${base()}/${key}.mp4`;
