import { createHmac } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { expect, type APIRequestContext } from "@playwright/test";
import { E2E_WHATSAPP_SECRET } from "./whatsapp-keys";

/** The e2e server writes WhatsApp messages to this folder instead of sending them (playwright.config.ts). */
const OUTBOX = path.join(process.cwd(), ".e2e-whatsapp");

type Sent = { id: string; to: string; template: { name: string; components: { parameters: { text: string }[] }[] } };

/** The latest message of a kind to a number (digits only, like 923001234567). Waits for it to arrive. */
export async function latestWhatsApp(to: string, kind: "confirm" | "shipped", after = 0) {
  let found: { id: string; template: string; values: string[] } | null = null;
  await expect(async () => {
    const files = (await readdir(OUTBOX).catch(() => [] as string[]))
      .filter((f) => f.endsWith(`-${to}-${kind}.json`) && Number(f.split("-")[0]) >= after)
      .sort();
    expect(files.length).toBeGreaterThan(0);
    const sent = JSON.parse(await readFile(path.join(OUTBOX, files[files.length - 1]), "utf8")) as Sent;
    found = { id: sent.id, template: sent.template.name, values: sent.template.components[0].parameters.map((p) => p.text) };
  }).toPass({ timeout: 15_000 });
  return found!;
}

/** Posts a webhook delivery as Meta would, signed with the app secret (or a wrong one). */
export async function postWebhook(request: APIRequestContext, value: object, secret = E2E_WHATSAPP_SECRET) {
  const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: "e2e", changes: [{ field: "messages", value: { messaging_product: "whatsapp", ...value } }] }] });
  return request.post("/api/whatsapp/webhook", {
    data: body,
    headers: { "Content-Type": "application/json", "X-Hub-Signature-256": `sha256=${createHmac("sha256", secret).update(body).digest("hex")}` },
  });
}

/** The customer tapping a quick-reply button on the message `contextId`. */
export const tap = (request: APIRequestContext, from: string, contextId: string, text: string) =>
  postWebhook(request, { messages: [{ context: { from: "15550000000", id: contextId }, from, id: `wamid.tap-${Date.now()}`, timestamp: "1", type: "button", button: { payload: text, text } }] });
