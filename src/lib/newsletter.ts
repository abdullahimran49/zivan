import "server-only";
import { normaliseEmail } from "./account/rules";
import { db } from "./db";

/**
 * Newsletter sign-ups. The shop keeps the list; nothing is emailed yet (no offer or code is promised
 * until the shop decides on one and a sender is set up). Signing up twice changes nothing, and the
 * answer is the same either way, so the form never tells whether an address is already on the list.
 */
export async function signUpForNewsletter(raw: unknown, source = "home"): Promise<{ ok: true } | { ok: false; error: string }> {
  const email = normaliseEmail(raw);
  if (!email) return { ok: false, error: "Enter your email address, like name@example.com." };
  await db.newsletterSignup.createMany({ data: [{ email, source: source.slice(0, 40) }], skipDuplicates: true });
  return { ok: true };
}
