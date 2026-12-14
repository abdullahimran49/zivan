import { checkoutDetails } from "@/lib/account/accounts";
import { getAccount } from "@/lib/account/session";
import { formatPkMobile } from "@/lib/pakistan";

/**
 * What checkout fills in for a signed-in shopper: their own email, name and saved address. Answers
 * signed-out visitors with { signedIn: false }. Never cached, never shared between visitors.
 */
export async function GET() {
  const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
  const account = await getAccount();
  if (!account) return Response.json({ signedIn: false }, { headers });
  const details = await checkoutDetails(account.id);
  if (!details) return Response.json({ signedIn: false }, { headers });
  return Response.json({ signedIn: true, details: { ...details, phone: details.phone ? formatPkMobile(details.phone) : "" } }, { headers });
}
