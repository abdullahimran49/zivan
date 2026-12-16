import { createHmac, timingSafeEqual } from "node:crypto";
import { formatPKR } from "../money";

/**
 * The WhatsApp Cloud API side of order messages (plan v2, "WhatsApp confirmation"): which template
 * each message uses and what fills it, reading Meta's webhooks, and checking their signature. Pure,
 * so it is unit-tested; sending and saving live in messages.ts.
 *
 * Templates are approved in Meta's WhatsApp Manager before launch (wording in
 * docs/whatsapp-templates.md). Their names and language can be changed with environment variables,
 * but the order of the {{1}}, {{2}}… values below must match the approved text.
 */

export type MessageKind = "CONFIRM" | "SHIPPED";

/** The quick-reply buttons on the confirmation template, exactly as approved. */
export const CONFIRM_BUTTON = "Confirm order";
export const CANCEL_BUTTON = "Cancel order";

export function templateName(kind: MessageKind, env: Record<string, string | undefined> = process.env) {
  return kind === "CONFIRM" ? env.WHATSAPP_TEMPLATE_CONFIRM || "order_confirmation" : env.WHATSAPP_TEMPLATE_SHIPPED || "order_shipped";
}

export const templateLanguage = (env: Record<string, string | undefined> = process.env) => env.WHATSAPP_TEMPLATE_LANGUAGE || "en";

export type OrderForMessage = {
  number: number;
  shipName: string;
  shipCity: string;
  totalMinor: number;
  advanceMinor: number;
  items: { name: string; quantity: number }[];
  courier?: string | null;
  trackingNumber?: string | null;
};

const orderCodeOf = (n: number) => `ZV-${n}`;
/** Meta refuses a body value with a line break, a tab or more than four spaces in a row. */
const oneLine = (s: string, max: number) => {
  const flat = s.replace(/[\r\n\t]+/g, " ").replace(/ {2,}/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat || "–";
};

/** "Zara Hoops × 2, Noor Ring", shortened to fit a template value. */
export function itemsText(items: OrderForMessage["items"]) {
  return oneLine(items.map((i) => (i.quantity > 1 ? `${i.name} × ${i.quantity}` : i.name)).join(", "), 200);
}

/**
 * The template's body values, in order.
 * - CONFIRM: {{1}} first name, {{2}} order number, {{3}} pieces, {{4}} cash to pay on delivery, {{5}} city.
 * - SHIPPED: {{1}} first name, {{2}} order number, {{3}} courier, {{4}} tracking number, {{5}} cash to pay.
 */
export function templateValues(kind: MessageKind, order: OrderForMessage): string[] {
  const first = oneLine(order.shipName.split(" ")[0] ?? "", 40);
  const cash = formatPKR(order.totalMinor - order.advanceMinor);
  return kind === "CONFIRM"
    ? [first, orderCodeOf(order.number), itemsText(order.items), cash, oneLine(order.shipCity, 60)]
    : [first, orderCodeOf(order.number), oneLine(order.courier ?? "", 40), oneLine(order.trackingNumber ?? "", 60), cash];
}

/** The Cloud API request body for a template message (POST /{phone-number-id}/messages). */
export function templateBody(to: string, kind: MessageKind, values: string[], env: Record<string, string | undefined> = process.env) {
  return namedTemplateBody(to, templateName(kind, env), values, env);
}

/** The same for any approved template, by name (the Owners' daily summary). */
export function namedTemplateBody(to: string, name: string, values: string[], env: Record<string, string | undefined> = process.env) {
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: to.replace(/\D/g, ""),
    type: "template",
    template: {
      name,
      language: { code: templateLanguage(env) },
      components: [{ type: "body", parameters: values.map((text) => ({ type: "text", text })) }],
    },
  };
}

/**
 * Meta's error codes after which sending the same message again cannot help: not on WhatsApp,
 * blocked the business, template missing or its values wrong, a bad parameter. Anything else
 * (rate limits, outages) is retried by the cron job.
 */
const FINAL_ERRORS = new Set([100, 131008, 131009, 131026, 130403, 132000, 132001, 132012]);
export const isFinalError = (code: number | undefined) => code !== undefined && FINAL_ERRORS.has(code);

// ─── Webhooks ────────────────────────────────────────────────────────────────

/** Statuses only move forward: a late "delivered" never replaces "read". */
const RANK = { QUEUED: 0, SKIPPED: 0, FAILED: 1, SENT: 2, DELIVERED: 3, READ: 4 } as const;
export type DeliveryStatus = keyof typeof RANK;

/** Whether a webhook's status should replace the one saved. A failure after delivery is ignored. */
export function statusMovesOn(from: DeliveryStatus, to: DeliveryStatus) {
  if (to === "FAILED") return from === "QUEUED" || from === "SENT";
  return RANK[to] > RANK[from];
}

export type StatusUpdate = { id: string; status: "SENT" | "DELIVERED" | "READ" | "FAILED"; error?: string };
export type ButtonReply = { contextId: string; from: string; text: string };

const statusMap: Record<string, StatusUpdate["status"]> = { sent: "SENT", delivered: "DELIVERED", read: "READ", failed: "FAILED" };

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown) => (typeof v === "string" ? v : "");

/**
 * The status updates and button taps in one webhook delivery. Anything else (other message types,
 * malformed parts) is skipped. A tap carries the id of the template message it was on (`context.id`)
 * and the button's label; Meta does not promise a custom payload, so neither is relied on.
 */
export function parseWebhook(payload: unknown): { statuses: StatusUpdate[]; replies: ButtonReply[] } {
  const statuses: StatusUpdate[] = [];
  const replies: ButtonReply[] = [];
  const root = obj(payload);
  if (root.object !== "whatsapp_business_account") return { statuses, replies };
  for (const entry of arr(root.entry)) {
    for (const change of arr(obj(entry).changes)) {
      const value = obj(obj(change).value);
      for (const s of arr(value.statuses)) {
        const st = obj(s);
        const status = statusMap[str(st.status)];
        if (!status || !str(st.id)) continue;
        const err = obj(arr(st.errors)[0]);
        const error = status === "FAILED" ? [err.code !== undefined && `(#${String(err.code)})`, str(err.title) || str(err.message)].filter(Boolean).join(" ").slice(0, 300) : undefined;
        statuses.push({ id: str(st.id), status, ...(error ? { error } : {}) });
      }
      for (const m of arr(value.messages)) {
        const msg = obj(m);
        const contextId = str(obj(msg.context).id);
        const from = str(msg.from);
        // Template quick replies arrive as type "button"; interactive messages as "interactive".
        const text = msg.type === "button" ? str(obj(msg.button).text) || str(obj(msg.button).payload) : msg.type === "interactive" ? str(obj(obj(msg.interactive).button_reply).title) : "";
        if (contextId && from && text) replies.push({ contextId, from, text });
      }
    }
  }
  return { statuses, replies };
}

/** What a tapped button asks for, by its label. */
export function replyIntent(text: string): "confirm" | "cancel" | null {
  const t = text.trim().toLowerCase();
  if (t === CONFIRM_BUTTON.toLowerCase()) return "confirm";
  if (t === CANCEL_BUTTON.toLowerCase()) return "cancel";
  return null;
}

/** Checks Meta's X-Hub-Signature-256 ("sha256=<hex>"): an HMAC-SHA256 of the exact body bytes, keyed with the app secret. */
export function signatureValid(rawBody: string, header: string | null, appSecret: string) {
  if (!header?.startsWith("sha256=") || !appSecret) return false;
  const given = Buffer.from(header.slice(7), "hex");
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest();
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Two Pakistani numbers are the same customer: "+923001234567" and "923001234567". */
export const samePhone = (a: string, b: string) => a.replace(/\D/g, "") !== "" && a.replace(/\D/g, "") === b.replace(/\D/g, "");
