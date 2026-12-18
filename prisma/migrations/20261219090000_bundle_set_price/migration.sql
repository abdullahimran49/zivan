-- Set prices (BUNDLE) now store the set's price in paisa instead of a percentage in basis points.
-- A set saved before this would read as a price of a few rupees, so each one is switched off until
-- staff enter its set price again. Nothing is deleted; past orders keep what they were charged.
UPDATE "Discount" SET "isActive" = false, "updatedAt" = CURRENT_TIMESTAMP
WHERE "kind" = 'BUNDLE' AND "isActive" = true;
