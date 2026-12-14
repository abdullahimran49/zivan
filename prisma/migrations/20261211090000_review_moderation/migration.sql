-- Reviews: a status (waiting, published, hidden) instead of an approved flag, one review per order
-- line, and when the shop replied or moderated. Reviews approved before keep showing (PUBLISHED).

CREATE TYPE "ReviewStatus" AS ENUM ('PENDING', 'PUBLISHED', 'HIDDEN');

ALTER TABLE "Review"
  ADD COLUMN "status" "ReviewStatus" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "orderItemId" TEXT,
  ADD COLUMN "repliedAt" TIMESTAMP(3),
  ADD COLUMN "moderatedAt" TIMESTAMP(3),
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "Review" SET "status" = 'PUBLISHED', "moderatedAt" = "createdAt" WHERE "isApproved";
UPDATE "Review" SET "repliedAt" = "createdAt" WHERE "reply" IS NOT NULL;

-- Prisma sets updatedAt itself; the default only filled the rows that already existed.
ALTER TABLE "Review" ALTER COLUMN "updatedAt" DROP DEFAULT;

DROP INDEX "Review_productId_isApproved_idx";
ALTER TABLE "Review" DROP COLUMN "isApproved";

CREATE UNIQUE INDEX "Review_orderItemId_key" ON "Review"("orderItemId");
CREATE INDEX "Review_productId_status_createdAt_idx" ON "Review"("productId", "status", "createdAt");
CREATE INDEX "Review_status_createdAt_idx" ON "Review"("status", "createdAt");

ALTER TABLE "Review" ADD CONSTRAINT "Review_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Limits the shop's rules also check, kept by the database whatever writes the row
-- (the rating is already held to 1-5 by Review_rating_range).
ALTER TABLE "Review" ADD CONSTRAINT "Review_photo_count" CHECK (cardinality("photoKeys") <= 3);
ALTER TABLE "Review" ADD CONSTRAINT "Review_text_length" CHECK (char_length("body") <= 2000 AND char_length(coalesce("title", '')) <= 100 AND char_length(coalesce("reply", '')) <= 1000);
