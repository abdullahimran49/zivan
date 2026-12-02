import "dotenv/config";
import { defineConfig } from "prisma/config";

// DATABASE_URL comes from .env.local / Vercel env (Neon). It may be unset for `prisma generate`.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env["DATABASE_URL"],
  },
});
