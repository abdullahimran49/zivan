"use server";

import { clientKey } from "@/lib/client-key";
import { signUpForNewsletter } from "@/lib/newsletter";
import { takeLimits } from "@/lib/rate-limit";

// Generous: Pakistani mobile networks put many phones behind one address. The hidden field stops most bots.
const PER_CLIENT = { limit: 20, windowMs: 10 * 60_000 };

export type NewsletterResult = { ok: true } | { ok: false; error: string };

/** The home page's sign-up form. A hidden field catches bots; each address may sign up a few times an hour. */
export async function newsletterSignUp(email: unknown, website: unknown): Promise<NewsletterResult> {
  if (typeof website === "string" && website) return { ok: true };
  const client = (await clientKey()) ?? "anonymous";
  if (!(await takeLimits(["newsletter:client", client, PER_CLIENT]))) return { ok: false, error: "Too many sign-ups from here. Please try again later." };
  return signUpForNewsletter(typeof email === "string" ? email.slice(0, 300) : null);
}
