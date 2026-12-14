import type { Prisma } from "@/generated/prisma/client";
import type { MessageKind } from "./templates";

/**
 * Saves a WhatsApp message to send, once per order and kind. Called inside the transaction that
 * places or books the order, so the message cannot be lost; messages.ts sends it.
 */
export async function queueMessage(tx: Prisma.TransactionClient, orderId: string, kind: MessageKind) {
  await tx.whatsAppMessage.upsert({ where: { orderId_kind: { orderId, kind } }, update: {}, create: { orderId, kind } });
}
