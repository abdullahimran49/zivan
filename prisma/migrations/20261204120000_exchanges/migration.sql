-- CreateEnum
CREATE TYPE "ExchangeReason" AS ENUM ('WRONG_SIZE', 'FAULTY', 'WRONG_ITEM', 'CHANGED_MIND', 'OTHER');

-- CreateEnum
CREATE TYPE "RefundMethod" AS ENUM ('BANK', 'JAZZCASH', 'EASYPAISA', 'RAAST', 'OTHER');

-- AlterEnum
BEGIN;
CREATE TYPE "ExchangeStatus_new" AS ENUM ('REQUESTED', 'APPROVED', 'RECEIVED', 'COMPLETED', 'REJECTED');
ALTER TABLE "public"."Exchange" ALTER COLUMN "status" DROP DEFAULT;
-- PICKED_UP (never used) becomes APPROVED, so the cast cannot fail on existing rows.
ALTER TABLE "Exchange" ALTER COLUMN "status" TYPE "ExchangeStatus_new" USING (CASE WHEN "status"::text = 'PICKED_UP' THEN 'APPROVED' ELSE "status"::text END::"ExchangeStatus_new");
ALTER TYPE "ExchangeStatus" RENAME TO "ExchangeStatus_old";
ALTER TYPE "ExchangeStatus_new" RENAME TO "ExchangeStatus";
DROP TYPE "public"."ExchangeStatus_old";
ALTER TABLE "Exchange" ALTER COLUMN "status" SET DEFAULT 'REQUESTED';
COMMIT;

-- AlterTable
ALTER TABLE "Exchange" ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "closedAt" TIMESTAMP(3),
ADD COLUMN     "creditMinor" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "feeMinor" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "inspectionNote" TEXT,
ADD COLUMN     "pickupCourier" TEXT,
ADD COLUMN     "pickupTracking" TEXT,
ADD COLUMN     "reasonCode" "ExchangeReason" NOT NULL DEFAULT 'OTHER',
ADD COLUMN     "receivedAt" TIMESTAMP(3),
ADD COLUMN     "refundMethod" "RefundMethod",
ADD COLUMN     "refundReference" TEXT,
ADD COLUMN     "refundedAt" TIMESTAMP(3),
ADD COLUMN     "rejectReason" TEXT,
ADD COLUMN     "replacementOrderId" TEXT,
ADD COLUMN     "requestedBy" TEXT NOT NULL DEFAULT 'customer',
ADD COLUMN     "shopPaysDelivery" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "wanted" TEXT;

-- Existing rows got 0; new rows always set it.
ALTER TABLE "Exchange" ALTER COLUMN "creditMinor" DROP DEFAULT;

-- CreateTable
CREATE TABLE "ExchangeItem" (
    "id" TEXT NOT NULL,
    "exchangeId" TEXT NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "restocked" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ExchangeItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ExchangeItem_exchangeId_orderItemId_key" ON "ExchangeItem"("exchangeId", "orderItemId");

-- CreateIndex
CREATE UNIQUE INDEX "Exchange_replacementOrderId_key" ON "Exchange"("replacementOrderId");

-- CreateIndex
CREATE INDEX "Exchange_status_createdAt_idx" ON "Exchange"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Exchange_orderId_idx" ON "Exchange"("orderId");

-- AddForeignKey
ALTER TABLE "Exchange" ADD CONSTRAINT "Exchange_replacementOrderId_fkey" FOREIGN KEY ("replacementOrderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExchangeItem" ADD CONSTRAINT "ExchangeItem_exchangeId_fkey" FOREIGN KEY ("exchangeId") REFERENCES "Exchange"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExchangeItem" ADD CONSTRAINT "ExchangeItem_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

