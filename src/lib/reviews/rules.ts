/**
 * Review rules (plan v2: reviews with photos on product pages; staff approve or hide, and reply).
 * Pure, so the customer form, the server and the tests agree.
 *
 * - Only customers who received the piece can review it: from their signed order link, once per piece
 *   per order, within REVIEW_RULES.windowDays of delivery. Every review is "verified".
 * - Nothing shows until staff publish it. Hidden reviews stay hidden; staff may publish them later.
 * - Text is plain text: no links (spam), no markup (it is rendered as text anyway).
 */
import { z } from "zod";

export const REVIEW_RULES = {
  /** Days after delivery a customer may still review. */
  windowDays: 90,
  maxPhotos: 3,
  titleMax: 80,
  bodyMin: 10,
  bodyMax: 1500,
  replyMax: 1000,
} as const;

export const REVIEW_STATUSES = ["PENDING", "PUBLISHED", "HIDDEN"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];
export const reviewStatusLabels: Record<ReviewStatus, string> = { PENDING: "Waiting", PUBLISHED: "Published", HIDDEN: "Hidden" };
export const isReviewStatus = (v: unknown): v is ReviewStatus => typeof v === "string" && (REVIEW_STATUSES as readonly string[]).includes(v);

const DAY = 86_400_000;

/** Whether a delivered order can still be reviewed, and until when. */
export function reviewWindow(deliveredAt: Date | null, now = new Date()) {
  if (!deliveredAt) return { open: false, closesAt: null };
  const closesAt = new Date(deliveredAt.getTime() + REVIEW_RULES.windowDays * DAY);
  return { open: now < closesAt, closesAt };
}

/**
 * Plain text as typed: Unicode normalised, control characters and invisible direction marks removed,
 * spaces tidied, at most one blank line in a row.
 */
export function cleanText(raw: string) {
  return raw
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F​-‏‪-‮⁦-⁩﻿]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Web addresses, including the ones people disguise ("www", "example.com", "example dot com"). */
const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|pk|net|org|io|co|shop|store|xyz|info|biz|link|ly)\b|\bdot\s?com\b)/i;
export const hasLink = (text: string) => LINK.test(text);

const text = (max: number, label: string) =>
  z
    .string()
    .transform(cleanText)
    .refine((v) => v.length <= max, `Keep the ${label} under ${max + 1} characters.`)
    .refine((v) => !hasLink(v), "Links are not allowed in reviews.");

export const reviewInputSchema = z.object({
  rating: z.coerce.number({ error: "Choose from 1 to 5 stars." }).int("Choose from 1 to 5 stars.").min(1, "Choose from 1 to 5 stars.").max(5, "Choose from 1 to 5 stars."),
  title: text(REVIEW_RULES.titleMax, "title").transform((v) => v || null),
  body: text(REVIEW_RULES.bodyMax, "review").refine((v) => v.length >= REVIEW_RULES.bodyMin, `Tell us a little more: at least ${REVIEW_RULES.bodyMin} characters.`),
});
export type ReviewInput = z.infer<typeof reviewInputSchema>;
export type ReviewErrors = Partial<Record<"rating" | "title" | "body" | "photos" | "form", string>>;

/** Reads the review form. Errors are keyed by field, so the form can show each beside its box. */
export function readReview(values: { rating: unknown; title: unknown; body: unknown }): { ok: true; input: ReviewInput } | { ok: false; errors: ReviewErrors } {
  const parsed = reviewInputSchema.safeParse({ rating: values.rating ?? "", title: String(values.title ?? ""), body: String(values.body ?? "") });
  if (parsed.success) return { ok: true, input: parsed.data };
  const errors: ReviewErrors = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0] as keyof ReviewErrors;
    errors[key] ??= issue.message;
  }
  return { ok: false, errors };
}

/** The shop's reply: plain text, links to the shop's own pages allowed (staff write it). */
export function readReply(raw: string): { ok: true; reply: string | null } | { ok: false; error: string } {
  const reply = cleanText(raw);
  if (reply.length > REVIEW_RULES.replyMax) return { ok: false, error: `Keep the reply under ${REVIEW_RULES.replyMax + 1} characters.` };
  return { ok: true, reply: reply || null };
}

/** The rating in words, for screen readers and plain places: "4 out of 5 stars". */
export const ratingText = (rating: number) => `${rating} out of 5 stars`;
