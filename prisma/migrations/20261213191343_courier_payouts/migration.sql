-- AlterTable
ALTER TABLE "Shipment" ADD COLUMN     "payoutId" TEXT;

-- CreateTable
CREATE TABLE "CourierPayout" (
    "id" TEXT NOT NULL,
    "courier" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "cashMinor" INTEGER NOT NULL,
    "feesMinor" INTEGER NOT NULL,
    "taxMinor" INTEGER NOT NULL,
    "note" TEXT,
    "staffId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CourierPayout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CourierPayout_receivedAt_idx" ON "CourierPayout"("receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CourierPayout_courier_reference_key" ON "CourierPayout"("courier", "reference");

-- CreateIndex
CREATE INDEX "Shipment_payoutId_idx" ON "Shipment"("payoutId");

-- AddForeignKey
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_payoutId_fkey" FOREIGN KEY ("payoutId") REFERENCES "CourierPayout"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourierPayout" ADD CONSTRAINT "CourierPayout_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "StaffUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
