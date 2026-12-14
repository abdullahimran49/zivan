-- One optional short video per product (src/lib/media/videos.ts). Only adds columns.
ALTER TABLE "Product" ADD COLUMN "videoKey" TEXT;
ALTER TABLE "Product" ADD COLUMN "videoAlt" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Product" ADD COLUMN "videoWidth" INTEGER;
ALTER TABLE "Product" ADD COLUMN "videoHeight" INTEGER;
