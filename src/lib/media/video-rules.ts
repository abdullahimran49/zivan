/**
 * Rules for a product's one short video, shared by the dashboard and the server. Pure. Phones
 * record MP4 (Android) or MOV (iPhone, "Most compatible" = H.264); both are stored as .mp4 and
 * served as video/mp4, which every current browser plays for H.264.
 */
export const VIDEO_RULES = {
  maxBytes: 30 * 1024 * 1024,
  maxSeconds: 60,
  types: ["video/mp4", "video/quicktime"] as readonly string[],
};

export class VideoError extends Error {}

/** Why a chosen file cannot be a product video, or null when it can. */
export function videoFileProblem(type: string, bytes: number, seconds?: number): string | null {
  if (!VIDEO_RULES.types.includes(type)) return "Use an MP4 or iPhone (MOV) video.";
  if (!Number.isInteger(bytes) || bytes <= 0) return "That video is empty.";
  if (bytes > VIDEO_RULES.maxBytes) return `That video is too large. Keep it under ${VIDEO_RULES.maxBytes / 1024 / 1024} MB (a short clip of 15–30 seconds).`;
  if (seconds !== undefined && seconds > VIDEO_RULES.maxSeconds) return `Keep the video under ${VIDEO_RULES.maxSeconds} seconds.`;
  return null;
}

/** Video keys are made by us: products/<product id>/video-<12 random letters and digits>. */
export const isVideoKeyFor = (key: string, productId: string) => new RegExp(`^products/${productId.replace(/[^a-z0-9]/gi, "")}/video-[a-z0-9]{12}$`).test(key);
