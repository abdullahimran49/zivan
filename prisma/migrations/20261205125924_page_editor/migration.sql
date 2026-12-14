-- AlterTable
ALTER TABLE "Page" ADD COLUMN     "cover" JSONB,
ADD COLUMN     "description" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "draft" JSONB,
ADD COLUMN     "draftSavedAt" TIMESTAMP(3),
ADD COLUMN     "intro" TEXT NOT NULL DEFAULT '';

-- CreateIndex
CREATE INDEX "Page_isJournal_isPublished_publishedAt_idx" ON "Page"("isJournal", "isPublished", "publishedAt");
