"use server";

import { updateTag } from "next/cache";
import { after } from "next/server";
import { CATALOG_TAG } from "@/lib/catalog";
import { isOrderAction, statusLabels, steps } from "@/lib/admin/order-flow";
import { addOrderNote, logMissedCall, moveOrder, OrderError, recordAdvance, refundAdvance, setCodBlocked, waiveAdvance } from "@/lib/admin/orders";
import { requireStaff } from "@/lib/staff/session";
import { deliverSoon, resendMessage } from "@/lib/whatsapp/messages";

export type OrderActionResult = { error?: string; done?: string };

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");

async function attempt(work: () => Promise<string>): Promise<OrderActionResult> {
  try {
    return { done: await work() };
  } catch (error) {
    if (error instanceof OrderError) return { error: error.message };
    throw error;
  }
}

export async function moveOrderAction(orderId: string, action: string, form: FormData): Promise<OrderActionResult> {
  const staff = await requireStaff("orders.view");
  if (!isOrderAction(action)) return { error: "Unknown step." };
  if (str(form.get("reason")) === "Other" && !str(form.get("note")).trim()) return { error: "Write the reason in Details." };
  return attempt(async () => {
    const { stockChanged } = await moveOrder(staff, orderId, action, {
      reason: str(form.get("reason")) === "Other" ? str(form.get("note")) : str(form.get("reason")),
      note: str(form.get("reason")) === "Other" ? undefined : str(form.get("note")),
      refused: str(form.get("refused")) === "yes",
      courier: str(form.get("courier")),
      trackingNumber: str(form.get("trackingNumber")),
      reference: str(form.get("reference")),
    });
    // Cancelled or returned pieces are for sale again: the shop's listings catch up now.
    if (stockChanged) updateTag(CATALOG_TAG);
    // Courier and tracking number to the customer on WhatsApp (tried again within seconds, then by the cron job).
    if (action === "book") after(() => deliverSoon(orderId, "SHIPPED"));
    return `Moved to "${statusLabels[steps[action].to]}".`;
  });
}

export async function logCallAction(orderId: string, form: FormData): Promise<OrderActionResult> {
  const staff = await requireStaff("orders.manage");
  return attempt(async () => {
    await logMissedCall(staff, orderId, str(form.get("note")));
    return "Call logged.";
  });
}

export async function addNoteAction(orderId: string, form: FormData): Promise<OrderActionResult> {
  const staff = await requireStaff("orders.view");
  return attempt(async () => {
    await addOrderNote(staff, orderId, str(form.get("body")));
    return "Note added.";
  });
}

export async function setCodAction(customerId: string, blocked: boolean): Promise<OrderActionResult> {
  const staff = await requireStaff("orders.manage");
  return attempt(async () => {
    await setCodBlocked(staff, customerId, blocked);
    return blocked ? "Cash on delivery switched off for this number." : "Cash on delivery switched back on for this number.";
  });
}

export async function recordAdvanceAction(orderId: string, form: FormData): Promise<OrderActionResult> {
  const staff = await requireStaff("orders.manage");
  return attempt(async () => {
    await recordAdvance(staff, orderId, str(form.get("reference")));
    return "Advance recorded. The order can be confirmed now.";
  });
}

export async function waiveAdvanceAction(orderId: string, form: FormData): Promise<OrderActionResult> {
  const staff = await requireStaff("orders.manage");
  return attempt(async () => {
    await waiveAdvance(staff, orderId, str(form.get("reason")));
    return "Advance waived. The rider collects the whole total.";
  });
}

export async function refundAdvanceAction(orderId: string, form: FormData): Promise<OrderActionResult> {
  const staff = await requireStaff("orders.manage");
  return attempt(async () => {
    await refundAdvance(staff, orderId, str(form.get("reference")));
    return "Advance marked refunded.";
  });
}

export async function resendWhatsAppAction(orderId: string, kind: string): Promise<OrderActionResult> {
  await requireStaff("orders.manage");
  if (kind !== "CONFIRM" && kind !== "SHIPPED") return { error: "Unknown message." };
  const status = await resendMessage(orderId, kind);
  if (status === "SENT") return { done: "Sent on WhatsApp." };
  if (status === "SKIPPED") return { error: "Not sent: WhatsApp is not set up yet, or the order has moved on." };
  if (status === "FAILED") return { error: "WhatsApp refused it again. The reason is shown below." };
  return { error: "This message is already on its way." };
}
