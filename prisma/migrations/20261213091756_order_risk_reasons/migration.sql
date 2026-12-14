-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "riskReasons" TEXT[] DEFAULT ARRAY[]::TEXT[];
