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
    url: process.env["DATABASE_URL"],
    // Only needed locally with `prisma dev`, whose shadow database runs on its own port.
    shadowDatabaseUrl: process.env["SHADOW_DATABASE_URL"],
  },
});
