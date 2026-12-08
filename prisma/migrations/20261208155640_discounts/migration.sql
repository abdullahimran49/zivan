-- The Discount table was never used before this migration; defaults keep any stray row valid.
-- AlterTable
ALTER TABLE "Discount" DROP COLUMN "usedCount",
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "collectionId" TEXT,
ADD COLUMN     "firstOrderOnly" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "line" "ProductLine",
ADD COLUMN     "minQuantity" INTEGER,
ADD COLUMN     "name" TEXT NOT NULL DEFAULT 'Discount',
ADD COLUMN     "oncePerCustomer" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Discount" ALTER COLUMN "name" DROP DEFAULT, ALTER COLUMN "updatedAt" DROP DEFAULT;
-- Codes are stored upper case, so a unique code is unique however it is typed.
ALTER TABLE "Discount" ADD CONSTRAINT "Discount_code_upper" CHECK ("code" IS NULL OR "code" = upper("code"));
-- Never a negative discount, limit or saving, whatever writes the row.
ALTER TABLE "Discount" ADD CONSTRAINT "Discount_amounts" CHECK ("value" >= 0 AND ("usageLimit" IS NULL OR "usageLimit" > 0) AND ("minSubtotalMinor" IS NULL OR "minSubtotalMinor" >= 0) AND ("minQuantity" IS NULL OR "minQuantity" > 0));

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "discountName" TEXT;

-- CreateTable
CREATE TABLE "DiscountRedemption" (
    "id" TEXT NOT NULL,
    "discountId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiscountRedemption_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DiscountRedemption_amount" CHECK ("amountMinor" >= 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "DiscountRedemption_orderId_key" ON "DiscountRedemption"("orderId");

-- CreateIndex
CREATE INDEX "DiscountRedemption_discountId_phone_idx" ON "DiscountRedemption"("discountId", "phone");

-- CreateIndex
CREATE INDEX "Discount_isActive_archivedAt_idx" ON "Discount"("isActive", "archivedAt");

-- AddForeignKey
ALTER TABLE "Discount" ADD CONSTRAINT "Discount_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "Collection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscountRedemption" ADD CONSTRAINT "DiscountRedemption_discountId_fkey" FOREIGN KEY ("discountId") REFERENCES "Discount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscountRedemption" ADD CONSTRAINT "DiscountRedemption_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
