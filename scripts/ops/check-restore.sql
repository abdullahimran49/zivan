-- Run by scripts/ops/restore-test.sh against a freshly restored backup. Fails (raises) when the
-- restore is not a usable copy of the shop; prints what it found either way.
\pset footer off
SELECT 'migrations' AS what, count(*) AS rows FROM "_prisma_migrations"
UNION ALL SELECT 'products', count(*) FROM "Product"
UNION ALL SELECT 'variants', count(*) FROM "Variant"
UNION ALL SELECT 'staff', count(*) FROM "StaffUser"
UNION ALL SELECT 'orders', count(*) FROM "Order"
UNION ALL SELECT 'customers', count(*) FROM "Customer"
UNION ALL SELECT 'settings', count(*) FROM "Setting";

SELECT number AS latest_order, "createdAt" AS placed FROM "Order" ORDER BY "createdAt" DESC LIMIT 1;

DO $$
BEGIN
  IF (SELECT count(*) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL) = 0 THEN
    RAISE EXCEPTION 'No finished migrations: the schema did not restore';
  END IF;
  IF (SELECT count(*) FROM "Product") = 0 THEN
    RAISE EXCEPTION 'No products: the catalog did not restore';
  END IF;
  IF (SELECT count(*) FROM "StaffUser") = 0 THEN
    RAISE EXCEPTION 'No staff accounts: the staff tables did not restore';
  END IF;
  -- Every order line must still point at its order (foreign keys restored, nothing half-loaded).
  IF EXISTS (SELECT 1 FROM "OrderItem" i LEFT JOIN "Order" o ON o.id = i."orderId" WHERE o.id IS NULL) THEN
    RAISE EXCEPTION 'Order lines without their order';
  END IF;
END $$;
