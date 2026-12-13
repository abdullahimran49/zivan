import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  CANCEL_BUTTON,
  CONFIRM_BUTTON,
  isFinalError,
  itemsText,
  parseWebhook,
  replyIntent,
  samePhone,
  signatureValid,
  statusMovesOn,
  templateBody,
  templateName,
  templateValues,
  type OrderForMessage,
} from "./templates";

const order: OrderForMessage = {
  number: 10042,
  shipName: "Ayesha Khan",
  shipCity: "Lahore",
  totalMinor: 5_200_00,
  advanceMinor: 250_00,
  items: [{ name: "Zara Hoops", quantity: 2 }, { name: "Noor Ring", quantity: 1 }],
  courier: "PostEx",
  trackingNumber: "PX123",
};

describe("template values", () => {
  it("fills the confirmation with first name, order, pieces, cash to collect and city", () => {
    expect(templateValues("CONFIRM", order)).toEqual(["Ayesha", "ZV-10042", "Zara Hoops × 2, Noor Ring", "Rs 4,950", "Lahore"]);
  });

  it("fills the shipped message with the courier and tracking number", () => {
    expect(templateValues("SHIPPED", order)).toEqual(["Ayesha", "ZV-10042", "PostEx", "PX123", "Rs 4,950"]);
  });

  it("never sends a value Meta refuses: no line breaks, no long runs of spaces, never empty", () => {
    const values = templateValues("SHIPPED", { ...order, shipName: "  ", courier: null, trackingNumber: "A\nB" });
    expect(values[0]).toBe("–");
    expect(values[2]).toBe("–");
    expect(values[3]).toBe("A B");
  });

  it("shortens a long list of pieces", () => {
    const text = itemsText(Array.from({ length: 40 }, (_, i) => ({ name: `Piece number ${i}`, quantity: 1 })));
    expect(text.length).toBeLessThanOrEqual(200);
    expect(text.endsWith("…")).toBe(true);
  });
});

describe("request body", () => {
  it("sends the template by name and language, digits only in the number", () => {
    const body = templateBody("+923001234567", "CONFIRM", ["a", "b"], { WHATSAPP_TEMPLATE_CONFIRM: "zivan_confirm", WHATSAPP_TEMPLATE_LANGUAGE: "en_US" });
    expect(body).toEqual({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: "923001234567",
      type: "template",
      template: { name: "zivan_confirm", language: { code: "en_US" }, components: [{ type: "body", parameters: [{ type: "text", text: "a" }, { type: "text", text: "b" }] }] },
    });
  });

  it("uses the default template names when none are set", () => {
    expect(templateName("CONFIRM", {})).toBe("order_confirmation");
    expect(templateName("SHIPPED", {})).toBe("order_shipped");
  });
});

describe("errors", () => {
  it("does not retry messages that can never be delivered", () => {
    expect(isFinalError(131026)).toBe(true); // not on WhatsApp
    expect(isFinalError(132001)).toBe(true); // template not approved
    expect(isFinalError(130429)).toBe(false); // rate limit: retry later
    expect(isFinalError(undefined)).toBe(false);
  });
});

describe("webhooks", () => {
  const wrap = (value: object) => ({ object: "whatsapp_business_account", entry: [{ id: "1", changes: [{ field: "messages", value }] }] });

  it("reads status updates, with the error of a failed one", () => {
    const parsed = parseWebhook(
      wrap({
        statuses: [
          { id: "wamid.A", status: "delivered", timestamp: "1", recipient_id: "923001234567" },
          { id: "wamid.B", status: "failed", errors: [{ code: 131026, title: "Message undeliverable" }] },
          { id: "wamid.C", status: "played" },
        ],
      }),
    );
    expect(parsed.statuses).toEqual([
      { id: "wamid.A", status: "DELIVERED" },
      { id: "wamid.B", status: "FAILED", error: "(#131026) Message undeliverable" },
    ]);
  });

  it("reads a quick-reply tap with the message it was on", () => {
    const parsed = parseWebhook(
      wrap({ messages: [{ context: { from: "15550783881", id: "wamid.CONF" }, from: "923001234567", id: "wamid.R", type: "button", button: { payload: CONFIRM_BUTTON, text: CONFIRM_BUTTON } }] }),
    );
    expect(parsed.replies).toEqual([{ contextId: "wamid.CONF", from: "923001234567", text: CONFIRM_BUTTON }]);
  });

  it("skips plain text messages, other objects and malformed parts", () => {
    expect(parseWebhook(wrap({ messages: [{ from: "923001234567", type: "text", text: { body: "yes" } }] })).replies).toEqual([]);
    expect(parseWebhook({ object: "page", entry: [] })).toEqual({ statuses: [], replies: [] });
    expect(parseWebhook(null)).toEqual({ statuses: [], replies: [] });
    expect(parseWebhook({ object: "whatsapp_business_account", entry: "x" })).toEqual({ statuses: [], replies: [] });
  });

  it("maps the button labels to what they ask for", () => {
    expect(replyIntent(CONFIRM_BUTTON)).toBe("confirm");
    expect(replyIntent(` ${CANCEL_BUTTON.toUpperCase()} `)).toBe("cancel");
    expect(replyIntent("Hi")).toBeNull();
  });

  it("only lets statuses move forward", () => {
    expect(statusMovesOn("SENT", "DELIVERED")).toBe(true);
    expect(statusMovesOn("READ", "DELIVERED")).toBe(false);
    expect(statusMovesOn("SENT", "FAILED")).toBe(true);
    expect(statusMovesOn("DELIVERED", "FAILED")).toBe(false);
    expect(statusMovesOn("QUEUED", "SENT")).toBe(true);
  });
});

describe("signatures", () => {
  const body = JSON.stringify({ object: "whatsapp_business_account", entry: [] });
  const sign = (b: string, secret: string) => `sha256=${createHmac("sha256", secret).update(b).digest("hex")}`;

  it("accepts Meta's signature of the exact body", () => {
    expect(signatureValid(body, sign(body, "app-secret"), "app-secret")).toBe(true);
  });

  it("refuses a wrong secret, a changed body, a missing or malformed header, and an empty secret", () => {
    expect(signatureValid(body, sign(body, "other"), "app-secret")).toBe(false);
    expect(signatureValid(`${body} `, sign(body, "app-secret"), "app-secret")).toBe(false);
    expect(signatureValid(body, null, "app-secret")).toBe(false);
    expect(signatureValid(body, "sha1=abc", "app-secret")).toBe(false);
    expect(signatureValid(body, "sha256=zz", "app-secret")).toBe(false);
    expect(signatureValid(body, sign(body, ""), "")).toBe(false);
  });
});

describe("phones", () => {
  it("matches a number with and without the plus", () => {
    expect(samePhone("+923001234567", "923001234567")).toBe(true);
    expect(samePhone("+923001234567", "923001234568")).toBe(false);
    expect(samePhone("", "")).toBe(false);
  });
});
