-- A cap on what a percentage discount takes off an order (paisa). Null = no cap.
ALTER TABLE "Discount" ADD COLUMN "maxDiscountMinor" INTEGER;
