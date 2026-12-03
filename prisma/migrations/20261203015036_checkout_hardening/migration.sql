-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "checkoutKey" TEXT;

-- AlterTable
ALTER TABLE "StockReservation" ADD COLUMN     "clientKey" TEXT;

-- CreateIndex
CREATE INDEX "Order_checkoutKey_idx" ON "Order"("checkoutKey");

-- CreateIndex
CREATE INDEX "Order_shipPhone_createdAt_idx" ON "Order"("shipPhone", "createdAt");

-- CreateIndex
CREATE INDEX "StockReservation_clientKey_expiresAt_idx" ON "StockReservation"("clientKey", "expiresAt");
