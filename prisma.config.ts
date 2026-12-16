import { config } from "dotenv";
import { defineConfig } from "prisma/config";

// Same files Next.js reads: .env.local (git-ignored, local secrets) wins over .env.
config({ path: [".env.local", ".env"], quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Migrations need a direct connection: Neon's pooled one (DATABASE_URL on Vercel) cannot hold the
    // advisory lock `prisma migrate deploy` takes. The Neon integration also sets DATABASE_URL_UNPOOLED.
    url: process.env["DATABASE_URL_UNPOOLED"] || process.env["DATABASE_URL"],
    // Only needed locally with `prisma dev`, whose shadow database runs on its own port.
    shadowDatabaseUrl: process.env["SHADOW_DATABASE_URL"],
  },
});
