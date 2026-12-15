-- Checkouts left behind by shoppers who asked for a WhatsApp reminder (src/lib/abandoned-cart.ts). Only adds.
CREATE TABLE "AbandonedCheckout" (
    "id" TEXT NOT NULL,
    "cartId" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "firstName" TEXT NOT NULL DEFAULT '',
    "lines" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "consentAt" TIMESTAMP(3) NOT NULL,
    "remindedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AbandonedCheckout_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AbandonedCheckout_cartId_key" ON "AbandonedCheckout"("cartId");
CREATE INDEX "AbandonedCheckout_status_updatedAt_idx" ON "AbandonedCheckout"("status", "updatedAt");
CREATE INDEX "AbandonedCheckout_phone_idx" ON "AbandonedCheckout"("phone");
