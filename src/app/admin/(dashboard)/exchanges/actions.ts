"use server";

import { updateTag } from "next/cache";
import { CATALOG_TAG } from "@/lib/catalog";
import { approveExchange, ExchangeError, receiveExchange, recordRefund, rejectExchange, requestExchange, sendReplacement } from "@/lib/exchanges/exchanges";
import { refundMethods, rupeesToPaisa, type RefundMethod, type RequestErrors } from "@/lib/exchanges/rules";
import { deletePrivateFile, ProofError, StorageUnavailableError, storeRefundProof } from "@/lib/media/private-files";
import { orderCode } from "@/lib/pakistan";
import { requireStaff } from "@/lib/staff/session";

/**
 * The exchanges desk. Every action checks the role itself (a server action is a public endpoint),
 * and the database layer re-checks the request's status under a row lock.
 */

export type ExchangeActionResult = { error?: string; done?: string; errors?: RequestErrors };

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");
const ID = /^[a-z0-9]{10,40}$/;

async function attempt(work: () => Promise<string>): Promise<ExchangeActionResult> {
  try {
    return { done: await work() };
  } catch (error) {
    if (error instanceof ExchangeError || error instanceof ProofError || error instanceof StorageUnavailableError) return { error: error.message };
    throw error;
  }
}

export async function approveExchangeAction(id: string, form: FormData): Promise<ExchangeActionResult> {
  const staff = await requireStaff("orders.manage");
  if (!ID.test(id)) return { error: "Unknown request." };
  return attempt(async () => {
    await approveExchange(staff, id, { shopPaysDelivery: str(form.get("shopPays")) === "yes", courier: str(form.get("courier")), trackingNumber: str(form.get("trackingNumber")) });
    return "Approved. The pickup is booked.";
  });
}

export async function rejectExchangeAction(id: string, form: FormData): Promise<ExchangeActionResult> {
  const staff = await requireStaff("orders.manage");
  if (!ID.test(id)) return { error: "Unknown request." };
  return attempt(async () => {
    await rejectExchange(staff, id, str(form.get("reason")));
    return "Declined. The customer sees the reason on their order page.";
  });
}

export async function receiveExchangeAction(id: string, form: FormData): Promise<ExchangeActionResult> {
  const staff = await requireStaff("orders.manage");
  if (!ID.test(id)) return { error: "Unknown request." };
  const restock = form.getAll("restock").filter((v): v is string => typeof v === "string" && ID.test(v)).slice(0, 50);
  return attempt(async () => {
    const { restocked, closed } = await receiveExchange(staff, id, { restock, note: str(form.get("note")) });
    if (restocked) updateTag(CATALOG_TAG);
    const stock = restocked ? "Received. Sellable pieces are back in stock." : "Received. Nothing went back into stock.";
    return closed ? `${stock} The delivery fee is as much as the pieces were worth, so there is nothing to refund and the request is closed.` : stock;
  });
}

export async function recordRefundAction(id: string, form: FormData): Promise<ExchangeActionResult> {
  const staff = await requireStaff("orders.manage");
  if (!ID.test(id)) return { error: "Unknown request." };
  const amountMinor = rupeesToPaisa(str(form.get("amount")));
  if (amountMinor === null || amountMinor <= 0) return { error: "Enter the amount sent, in rupees." };
  const method = str(form.get("method"));
  if (!(refundMethods as readonly string[]).includes(method)) return { error: "Choose how the money was sent." };
  const reference = str(form.get("reference")).trim();
  if (reference.length < 3) return { error: "Enter the transaction ID or reference from the transfer." };
  const proof = form.get("proof");
  if (!(proof instanceof Blob) || proof.size === 0) return { error: "Add a photo or screenshot of the transfer receipt." };

  return attempt(async () => {
    const proofKey = await storeRefundProof(id, proof);
    try {
      await recordRefund(staff, id, { amountMinor, method: method as RefundMethod, reference, proofKey });
    } catch (error) {
      await deletePrivateFile(proofKey);
      throw error;
    }
    return "Refund logged with its receipt. The request is closed.";
  });
}

export async function sendReplacementAction(id: string, form: FormData): Promise<ExchangeActionResult> {
  const staff = await requireStaff("orders.manage");
  if (!ID.test(id)) return { error: "Unknown request." };
  const skus = form.getAll("sku").slice(0, 5).map((v) => (typeof v === "string" ? v : ""));
  const qtys = form.getAll("quantity").slice(0, 5).map((v) => (typeof v === "string" && /^\d{1,2}$/.test(v) ? Number(v) : 0));
  const lines = skus.map((sku, i) => ({ sku, quantity: qtys[i] ?? 0 })).filter((l) => l.sku.trim());
  return attempt(async () => {
    const r = await sendReplacement(staff, id, lines);
    updateTag(CATALOG_TAG);
    const collect = r.customerPays > 0 ? ` Collect ${(r.customerPays / 100).toLocaleString("en-PK")} rupees on delivery.` : "";
    const owed = r.refundDue > 0 ? " The difference is still to be refunded." : "";
    return `Replacement order ${orderCode(r.number)} created and confirmed.${collect}${owed}`;
  });
}

/** A request the customer made on WhatsApp, recorded by staff (allowed after the 7 days). */
export async function startExchangeAction(orderId: string, form: FormData): Promise<ExchangeActionResult> {
  const staff = await requireStaff("orders.manage");
  if (!ID.test(orderId)) return { error: "Unknown order." };
  const quantities: Record<string, number> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value === "string" && key.startsWith("qty:") && Object.keys(quantities).length < 50) quantities[key.slice(4, 64)] = /^\d{1,2}$/.test(value) ? Number(value) : -1;
  }
  const result = await requestExchange(orderId, { quantities, reasonCode: str(form.get("reasonCode")), reason: str(form.get("reason")), isRefund: str(form.get("kind")), wanted: str(form.get("wanted")) }, { kind: "staff", staff });
  if (!result.ok) return { error: result.message ?? "Check the highlighted answers.", errors: result.errors };
  return { done: "Request recorded. It is in Exchanges, To decide." };
}
