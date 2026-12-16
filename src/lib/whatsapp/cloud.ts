import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { isFinalError, namedTemplateBody, templateName, type MessageKind } from "./templates";

/**
 * Sends one template message through the WhatsApp Cloud API. Without its keys, local development
 * and the end-to-end tests write the message to an outbox folder instead (like emails, see
 * email/resend.ts); a deployed site without keys sends nothing and reports "skipped", so staff
 * fall back to the one-tap WhatsApp links on the order page. Times out rather than hang a request.
 */

export type SendResult = { ok: true; id: string } | { ok: false; skipped: true } | { ok: false; skipped?: false; error: string; final: boolean };

export function whatsappConfigured() {
  return Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

/** WHATSAPP_OUTBOX_DIR when set (end-to-end tests), else `.whatsapp-outbox/` in development without keys. Never on Vercel production. */
export function whatsappOutboxDir(): string | null {
  if (process.env.VERCEL_ENV === "production") return null;
  if (process.env.WHATSAPP_OUTBOX_DIR) return path.resolve(process.env.WHATSAPP_OUTBOX_DIR);
  if (process.env.NODE_ENV === "development" && !whatsappConfigured()) return path.join(process.cwd(), ".whatsapp-outbox");
  return null;
}

const graphVersion = () => process.env.WHATSAPP_GRAPH_VERSION || "v26.0";

export function sendTemplate(to: string, kind: MessageKind, values: string[]): Promise<SendResult> {
  return sendNamedTemplate(to, templateName(kind), values, kind.toLowerCase());
}

/** Any approved template by name; `tag` names the outbox file in development and tests. */
export async function sendNamedTemplate(to: string, name: string, values: string[], tag = name): Promise<SendResult> {
  const body = namedTemplateBody(to, name, values);
  const outbox = whatsappOutboxDir();
  if (outbox) {
    const id = `wamid.local-${randomBytes(8).toString("hex")}`;
    await mkdir(outbox, { recursive: true });
    await writeFile(path.join(outbox, `${Date.now()}-${body.to}-${tag.replace(/[^a-z0-9_-]/gi, "")}.json`), JSON.stringify({ id, ...body }, null, 2));
    return { ok: true, id };
  }
  if (!whatsappConfigured()) return { ok: false, skipped: true };

  try {
    const response = await fetch(`https://graph.facebook.com/${graphVersion()}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    const json = (await response.json().catch(() => ({}))) as { messages?: { id?: string }[]; error?: { code?: number; message?: string } };
    const id = json.messages?.[0]?.id;
    if (response.ok && id) return { ok: true, id };
    const code = json.error?.code;
    // The code and Meta's short message only: never the request, which holds the customer's number.
    return { ok: false, error: `${code !== undefined ? `(#${code}) ` : ""}${(json.error?.message ?? `HTTP ${response.status}`).slice(0, 200)}`, final: isFinalError(code) };
  } catch (error) {
    return { ok: false, error: error instanceof Error && error.name === "TimeoutError" ? "WhatsApp did not answer in time" : "WhatsApp could not be reached", final: false };
  }
}
