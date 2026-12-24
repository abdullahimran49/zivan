-- 20261219090000_bundle_set_price switched off set prices saved as a percentage, but left the old
-- number in place: "20%" (2000 basis points) would show in the editor as a set price of Rs 20, and
-- could be switched back on by mistake. Clear it, so the editor refuses to save the discount until
-- staff type the set's real price. Percentages went up to 90% (9000), so a value above that is a
-- price already typed again and is kept. A set price has no cap, so old caps go too.
UPDATE "Discount" SET "value" = 0, "isActive" = false, "updatedAt" = CURRENT_TIMESTAMP
WHERE "kind" = 'BUNDLE' AND "value" <= 9000;

UPDATE "Discount" SET "maxDiscountMinor" = NULL, "updatedAt" = CURRENT_TIMESTAMP
WHERE "kind" = 'BUNDLE' AND "maxDiscountMinor" IS NOT NULL;
