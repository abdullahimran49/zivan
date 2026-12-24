/**
 * Creates the first Owner account, or resets an existing Owner's password, from environment variables:
 *
 *   STAFF_OWNER_EMAIL, STAFF_OWNER_NAME, STAFF_OWNER_PASSWORD   (see .env.example)
 *   npm run staff:owner
 *
 * Works on any database, production included, because the store needs one Owner to sign in at all.
 * A reset also signs the Owner out everywhere and removes their 2FA, so a lost phone can be recovered
 * by whoever controls the server's environment. The Owner sets up 2FA again at the next sign-in.
 */
import { config } from "dotenv";
import { hashPassword } from "better-auth/crypto";
import { PrismaClient } from "../src/generated/prisma/client";
import { adapterFor } from "../src/lib/db-adapter";

config({ path: [".env.local", ".env"], quiet: true });

const MIN = 12; // keep in step with STAFF_PASSWORD_MIN in src/lib/auth.ts

async function main() {
  const url = process.env.DATABASE_URL;
  const email = process.env.STAFF_OWNER_EMAIL?.trim().toLowerCase();
  const name = process.env.STAFF_OWNER_NAME?.trim() || "Owner";
  const password = process.env.STAFF_OWNER_PASSWORD ?? "";
  if (!url) throw new Error("DATABASE_URL is not set.");
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Set STAFF_OWNER_EMAIL to the Owner's email address.");
  if (password.length < MIN) throw new Error(`Set STAFF_OWNER_PASSWORD to at least ${MIN} characters.`);

  console.log(`Database: ${new URL(url).hostname}`);
  const db = new PrismaClient({ adapter: adapterFor(url) });
  try {
    const hash = await hashPassword(password);
    const owner = await db.$transaction(async (tx) => {
      const user = await tx.staffUser.upsert({
        where: { email },
        update: { role: "OWNER", isActive: true, twoFactorEnabled: false },
        create: { email, name, role: "OWNER", emailVerified: true },
      });
      const credential = await tx.staffAccount.findFirst({ where: { userId: user.id, providerId: "credential" } });
      if (credential) await tx.staffAccount.update({ where: { id: credential.id }, data: { password: hash } });
      else await tx.staffAccount.create({ data: { userId: user.id, accountId: user.id, providerId: "credential", password: hash } });
      await tx.staffTwoFactor.deleteMany({ where: { userId: user.id } });
      const signedOut = await tx.staffSession.deleteMany({ where: { userId: user.id } });
      await tx.auditLog.create({
        data: { staffId: user.id, action: credential ? "staff.owner-reset" : "staff.owner-created", entity: "StaffUser", entityId: user.id, after: { email, signedOut: signedOut.count } },
      });
      return { user, created: !credential };
    });
    console.log(`${owner.created ? "Created" : "Reset"} the Owner account for ${owner.user.email}. They set up 2FA at their next sign-in.`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
