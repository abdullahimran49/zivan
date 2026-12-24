"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { accountOrders, claimOrder, deleteAccount, deleteAddress, saveAddress, saveDetails } from "@/lib/account/accounts";
import { maskEmail, normaliseCode, normaliseEmail, safeNext, type AddressErrors } from "@/lib/account/rules";
import { endSession, getAccount, touchSession } from "@/lib/account/session";
import { startSignIn, verifyCode, verifyLink } from "@/lib/account/sign-in";
import { clientKey } from "@/lib/client-key";
import { takeLimits } from "@/lib/rate-limit";
import { parseOrderNumber, TRACK_LIMITS } from "@/lib/track";

const str = (form: FormData, key: string, max = 200) => {
  const v = form.get(key);
  return typeof v === "string" ? v.slice(0, max) : "";
};
const ID = /^[a-z0-9]{10,40}$/;

// Per address, shared by every server. The per-email limits are counted in sign-in.ts.
const SEND_LIMIT = { limit: 10, windowMs: 60 * 60_000 };
const CODE_LIMIT = { limit: 20, windowMs: 15 * 60_000 };

const client = async () => (await clientKey()) ?? "anonymous";

/* ----------------------------------------------------------------- sign in */

export type SignInState = { step: "email" | "code"; email?: string; masked?: string; error?: string };

/** Step 1: email a link and code. Step 2 (the same form): check the code. */
export async function signInAction(_prev: SignInState, form: FormData): Promise<SignInState> {
  const next = safeNext(str(form, "next"));
  if (str(form, "website")) return { step: "email", error: "Something went wrong. Please try again." };

  if (form.get("intent") === "code") {
    const email = normaliseEmail(str(form, "email", 300));
    const code = normaliseCode(str(form, "code", 20));
    if (!email) return { step: "email", error: "Enter your email address again." };
    const back = { step: "code" as const, email, masked: maskEmail(email) };
    if (!code) return { ...back, error: "Enter the 6-digit code from the email." };
    if (!(await takeLimits(["signin:code", await client(), CODE_LIMIT]))) return { ...back, error: "Too many tries. Please wait 15 minutes." };
    const result = await verifyCode(email, code, next);
    if (!result.ok) return { ...back, error: result.error };
    redirect(result.next);
  }

  const email = normaliseEmail(str(form, "email", 300));
  if (!email) return { step: "email", error: "Enter your email address, like name@example.com." };
  if (!(await takeLimits(["signin:send", await client(), SEND_LIMIT]))) return { step: "email", email, error: "Too many emails from here. Please wait an hour." };
  const sent = await startSignIn(email, next);
  if (!sent.ok) {
    const error =
      sent.reason === "limited"
        ? "We have already sent several emails to this address. Check your inbox and spam folder, or try again in an hour."
        : sent.reason === "unavailable"
          ? "Signing in is not available yet. You can still order without an account, and find orders with Track order."
          : "We could not send the email. Please try again in a moment.";
    return { step: "email", email, error };
  }
  return { step: "code", email, masked: maskEmail(email) };
}

/** The emailed link, confirmed with a button so mail scanners that open links do not use it up. */
export async function verifyLinkAction(form: FormData): Promise<{ error: string }> {
  const result = await verifyLink(str(form, "token", 100), str(form, "next"));
  if (!result.ok) return { error: result.error };
  redirect(result.next);
}

export async function signOutAction(form: FormData) {
  await endSession({ everywhere: form.get("everywhere") === "1" });
  redirect("/");
}

/* ----------------------------------------------------------------- account */

async function signedIn(next: string) {
  const account = await getAccount();
  if (!account) redirect(`/account/sign-in?next=${encodeURIComponent(next)}`);
  await touchSession(account);
  return account;
}

export type ClaimState = { error?: string; done?: string; number?: string; phone?: string };

/** Adds an order placed without signing in, proved like Track order (number + mobile). */
export async function claimOrderAction(_prev: ClaimState, form: FormData): Promise<ClaimState> {
  const account = await signedIn("/account");
  const back = { number: str(form, "number", 30), phone: str(form, "phone", 30) };
  const number = parseOrderNumber(back.number);
  if (!number) return { ...back, error: "Enter your order number, for example ZV-10042." };
  // Guesses at an order's mobile share one count with Track order: the same proof, the same limit.
  if (!(await takeLimits(["claim:client", await client(), TRACK_LIMITS.perClient], ["track:order", String(number), TRACK_LIMITS.perOrder]))) return { ...back, error: "Too many tries. Please wait 15 minutes." };
  const result = await claimOrder(account.id, number, back.phone);
  if (!result.ok) return { ...back, error: result.error };
  revalidatePath("/account");
  const orders = await accountOrders(account.id);
  return { done: `Order ZV-${number} is now in your account (${orders.length} ${orders.length === 1 ? "order" : "orders"}).` };
}

export type AddressState = { error?: string; errors?: AddressErrors; done?: boolean };

export async function saveAddressAction(form: FormData): Promise<AddressState> {
  const account = await signedIn("/account/addresses");
  const id = str(form, "id", 50);
  if (id && !ID.test(id)) return { error: "This address no longer exists." };
  const raw = { name: str(form, "name", 200), phone: str(form, "phone", 40), line1: str(form, "line1", 400), area: str(form, "area", 200), city: str(form, "city", 100) };
  const result = await saveAddress(account.id, id || null, raw, form.get("isDefault") === "on");
  if (!result.ok) return { error: result.error ?? "Please check the highlighted fields.", errors: result.errors };
  revalidatePath("/account/addresses");
  return { done: true };
}

export async function deleteAddressAction(form: FormData) {
  const account = await signedIn("/account/addresses");
  const id = str(form, "id", 50);
  if (ID.test(id)) await deleteAddress(account.id, id);
  revalidatePath("/account/addresses");
}

export type DetailsState = { errors?: { name?: string; phone?: string }; done?: boolean };

export async function saveDetailsAction(form: FormData): Promise<DetailsState> {
  const account = await signedIn("/account/details");
  const result = await saveDetails(account.id, { name: str(form, "name", 200), phone: str(form, "phone", 40) });
  if (!result.ok) return { errors: result.errors };
  revalidatePath("/account");
  revalidatePath("/account/details");
  return { done: true };
}

/** Deletes the account once the shopper types DELETE. */
export async function deleteAccountAction(form: FormData): Promise<{ error?: string }> {
  const account = await signedIn("/account/details");
  if (str(form, "confirm", 20).trim().toUpperCase() !== "DELETE") return { error: "Type DELETE to confirm." };
  await deleteAccount(account.id);
  await endSession();
  redirect("/?account=deleted");
}
