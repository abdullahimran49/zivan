-- Shopper accounts: email sign-in (link or code), sessions, saved addresses, and the wishlist kept
-- on the account. Orders gain the account that placed or claimed them.

-- Saved wishlists belonged to customers (phone numbers), which nothing ever wrote; they move to
-- accounts, so any rows are dropped rather than guessed at.
DELETE FROM "WishlistItem";

-- DropForeignKey
ALTER TABLE "WishlistItem" DROP CONSTRAINT "WishlistItem_customerId_fkey";

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "accountId" TEXT;

-- AlterTable
ALTER TABLE "WishlistItem" DROP CONSTRAINT "WishlistItem_pkey",
DROP COLUMN "customerId",
ADD COLUMN     "accountId" TEXT NOT NULL,
ADD CONSTRAINT "WishlistItem_pkey" PRIMARY KEY ("accountId", "productId");

-- CreateTable
CREATE TABLE "ShopperAccount" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "phone" TEXT,
    "lastSignInAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShopperAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopperSession" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopperSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopperSignIn" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopperSignIn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopperAddress" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "line1" TEXT NOT NULL,
    "area" TEXT,
    "city" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShopperAddress_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ShopperAccount_email_key" ON "ShopperAccount"("email");

-- CreateIndex
CREATE UNIQUE INDEX "ShopperSession_tokenHash_key" ON "ShopperSession"("tokenHash");

-- CreateIndex
CREATE INDEX "ShopperSession_accountId_idx" ON "ShopperSession"("accountId");

-- CreateIndex
CREATE UNIQUE INDEX "ShopperSignIn_tokenHash_key" ON "ShopperSignIn"("tokenHash");

-- CreateIndex
CREATE INDEX "ShopperSignIn_email_createdAt_idx" ON "ShopperSignIn"("email", "createdAt");

-- CreateIndex
CREATE INDEX "ShopperAddress_accountId_idx" ON "ShopperAddress"("accountId");

-- CreateIndex
CREATE INDEX "Order_accountId_createdAt_idx" ON "Order"("accountId", "createdAt");

-- AddForeignKey
ALTER TABLE "WishlistItem" ADD CONSTRAINT "WishlistItem_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ShopperAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopperSession" ADD CONSTRAINT "ShopperSession_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ShopperAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopperAddress" ADD CONSTRAINT "ShopperAddress_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ShopperAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ShopperAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Limits the code also checks, kept by the database whatever writes the row.
ALTER TABLE "ShopperAccount" ADD CONSTRAINT "ShopperAccount_email_lower" CHECK ("email" = lower("email") AND char_length("email") <= 254);
ALTER TABLE "ShopperSignIn" ADD CONSTRAINT "ShopperSignIn_attempts_range" CHECK ("attempts" BETWEEN 0 AND 10);
