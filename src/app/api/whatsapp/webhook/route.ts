import { timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import { CATALOG_TAG } from "@/lib/catalog";
import { applyReply, applyStatuses } from "@/lib/whatsapp/messages";
import { parseWebhook, signatureValid } from "@/lib/whatsapp/templates";

/**
 * Meta's WhatsApp webhook: delivery and read receipts, and the customer's Confirm or Cancel tap.
 * Subscribe it in the app's WhatsApp settings with WHATSAPP_VERIFY_TOKEN; every delivery is signed
 * with the app secret (WHATSAPP_APP_SECRET) and anything unsigned is refused. Meta retries a delivery
 * for days until it gets a 200, so handling is safe to repeat.
 */

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Meta checks the endpoint once when it is subscribed: echo the challenge if the token is ours. */
export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const token = process.env.WHATSAPP_VERIFY_TOKEN ?? "";
  if (params.get("hub.mode") !== "subscribe" || !token || !same(params.get("hub.verify_token") ?? "", token)) {
    return new Response("Forbidden", { status: 403 });
  }
  return new Response(params.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
}

export async function POST(request: Request) {
  const secret = process.env.WHATSAPP_APP_SECRET ?? "";
  if (!secret) return new Response("Not set up", { status: 503 });
  // The signature covers the exact bytes Meta sent: read them before any parsing.
  const raw = await request.text();
  if (raw.length > 3_000_000 || !signatureValid(raw, request.headers.get("x-hub-signature-256"), secret)) {
    return new Response("Bad signature", { status: 401 });
  }
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  const { statuses, replies } = parseWebhook(payload);
  await applyStatuses(statuses);
  let stockChanged = false;
  for (const reply of replies) stockChanged = (await applyReply(reply)).stockChanged || stockChanged;
  // A cancelled order put its pieces back on sale.
  if (stockChanged) revalidateTag(CATALOG_TAG, "max");
  return new Response("OK", { status: 200 });
}
