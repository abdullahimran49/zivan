import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaPg } from "@prisma/adapter-pg";

/**
 * Neon's serverless driver for Neon databases (production and previews), plain node-postgres for
 * local `prisma dev` and the CI Postgres service. Shared by the app and the seed script.
 * DATABASE_POOL_MAX caps connections per process; set it to 1 for `prisma dev`, which serves one connection at a time.
 */
export function adapterFor(connectionString: string) {
  const host = new URL(connectionString).hostname;
  if (host.endsWith(".neon.tech")) return new PrismaNeon({ connectionString });
  const max = Number(process.env.DATABASE_POOL_MAX) || undefined;
  return new PrismaPg({ connectionString, ...(max ? { max } : {}) });
}
