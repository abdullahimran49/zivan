import { z } from "zod";
import { isCollectionSlug } from "./collections";
import { giftEdit, isCollectionEdit } from "./gifts";
import { HIDDEN_CHARACTERS } from "./text-rules";

/**
 * What the client edits on the home page (plan v2, "Homepage and pages"): the announcement bar, the
 * hero (words, buttons, photo), the photos on the Silver and Fashion tiles and the featured collection rows. Pure, so the dashboard, the shop and
 * the tests share one set of rules. Stored as JSON in two Setting rows: a draft the staff preview, and
 * the published copy the shop shows. Stored values are read back through `parseHome`, never trusted.
 */

export const HOME_TAG = "home";
/** Set by the proxy on /preview/home only: the layout then draws the draft's announcement bar. */
export const PREVIEW_HEADER = "x-zivan-preview";
export const HOME_DRAFT_KEY = "home.draft";
export const HOME_PUBLISHED_KEY = "home.published";

export const LIMITS = {
  messages: 3,
  message: 90,
  eyebrow: 40,
  headline: 60,
  emphasis: 40,
  intro: 240,
  buttonLabel: 24,
  href: 200,
  alt: 200,
  rows: 4,
  rowTitle: 40,
} as const;

/** Photo keys come only from the home photo upload: `home/` and the random name it makes. */
export const HOME_PHOTO_KEY = /^home\/[a-z0-9]{12}$/;
/** Hero video keys come only from the home video upload: `home/video-` and a random name. */
export const HOME_VIDEO_KEY = /^home\/video-[a-z0-9]{12}$/;

/**
 * A link on the home page must stay on this shop: a path starting with one "/", in plain URL
 * characters. Anything else (another site, "//evil.com", "/\evil.com", "javascript:") is refused.
 */
export function isInternalHref(href: string) {
  return (
    href.length <= LIMITS.href &&
    /^\/(?![/\\])[A-Za-z0-9\-._~%!$&'()*+,;=:@/?#]*$/.test(href) &&
    !href.includes("\\") &&
    !/%(2f|5c)/i.test(href.split(/[?#]/)[0]) // no encoded slashes that turn into "//" later
  );
}

const text = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label}: keep it under ${max + 1} characters.`)
    .refine((s) => !HIDDEN_CHARACTERS.test(s), `${label}: remove hidden characters.`);
const required = (max: number, label: string) => text(max, label).min(1, `${label}: this is needed.`);

const button = z
  .object({
    label: required(LIMITS.buttonLabel, "Button words"),
    href: z.string().trim().refine(isInternalHref, "Button link: use a page on this shop, starting with /, like /silver."),
  })
  .strict();

const photo = z
  .object({
    key: z.string().regex(HOME_PHOTO_KEY),
    width: z.number().int().min(1).max(20_000),
    height: z.number().int().min(1).max(20_000),
    alt: required(LIMITS.alt, "Photo description"),
  })
  .strict();

/** The hero's desktop video (src/lib/media/videos.ts). Phones, and anyone who asks for less motion, see the photo. */
const video = z
  .object({
    key: z.string().regex(HOME_VIDEO_KEY),
    width: z.number().int().min(1).max(20_000),
    height: z.number().int().min(1).max(20_000),
  })
  .strict();

const row = z
  .object({
    collection: z.string().refine(isCollectionSlug, "Choose a collection."),
    eyebrow: text(LIMITS.eyebrow, "Small line above"),
    title: required(LIMITS.rowTitle, "Row title"),
  })
  .strict();

export const homeSchema = z
  .object({
    announcement: z.array(required(LIMITS.message, "Message")).max(LIMITS.messages),
    hero: z
      .object({
        eyebrow: text(LIMITS.eyebrow, "Small line above"),
        headline: required(LIMITS.headline, "Headline"),
        emphasis: text(LIMITS.emphasis, "Second line"),
        intro: text(LIMITS.intro, "Introduction"),
        primary: button,
        secondary: button.nullable(),
        photo: photo.nullable(),
        // Added later: versions saved before videos existed have no such field, and still fit.
        video: video.nullable().default(null),
      })
      .strict()
      .refine((h) => !h.video || h.photo, { message: "Add a photo as well. Phones show the photo, and it shows while the video loads.", path: ["video"] }),
    // The two line tiles under the "Why ZIVAN" strip. Added later: older versions have no such field.
    lines: z
      .object({ silver: photo.nullable(), fashion: photo.nullable() })
      .strict()
      .default({ silver: null, fashion: null }),
    rows: z
      .array(row)
      .max(LIMITS.rows)
      .refine((rows) => new Set(rows.map((r) => r.collection)).size === rows.length, "Each collection can be shown once."),
  })
  .strict();

export type HomeContent = z.infer<typeof homeSchema>;
export type HomeRow = HomeContent["rows"][number];
export type HomePhoto = NonNullable<HomeContent["hero"]["photo"]>;
export type HomeLine = keyof HomeContent["lines"];

/** The home page as it was built, used until the client publishes their own. */
export const defaultHome: HomeContent = {
  announcement: ["Cash on delivery across Pakistan", "Free delivery over Rs 5,000"],
  hero: {
    eyebrow: "The Silver Edit, 2026",
    headline: "Made to be worn,",
    emphasis: "every day.",
    intro: "Hallmarked 925 sterling silver and gold-plated fashion pieces, designed in Pakistan for the moments you live in.",
    primary: { label: "Shop Silver", href: "/silver" },
    secondary: { label: "Shop Fashion", href: "/fashion" },
    photo: null,
    video: null,
  },
  lines: { silver: null, fashion: null },
  rows: [
    { collection: "new-in", eyebrow: "Just arrived", title: "New in" },
    { collection: "bestsellers", eyebrow: "Most loved", title: "Bestsellers" },
  ],
};

/** A stored value as home content, or null when it is missing or does not fit the rules. */
export function parseHome(value: unknown): HomeContent | null {
  const parsed = homeSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Where a featured row's "View all" leads: the collection's own page on the shop. */
export function rowHref(slug: string) {
  if (slug === "new-in") return "/new";
  const edit = giftEdit(slug);
  return edit && isCollectionEdit(edit) ? `/gifts/${slug}` : `/collections/${slug}`;
}

/** Photo and video keys one content version uses, for removing files nobody shows any more. */
export const mediaKeys = (content: HomeContent | null) =>
  [content?.hero.photo?.key, content?.hero.video?.key, content?.lines.silver?.key, content?.lines.fashion?.key].filter((k): k is string => Boolean(k));
