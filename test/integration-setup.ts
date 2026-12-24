import { config } from "dotenv";
import { vi } from "vitest";
import { isLocalDatabase } from "../src/lib/seed-guard";

config({ path: [".env.local", ".env"], quiet: true });
if (!process.env.DATABASE_URL) throw new Error("Integration tests need DATABASE_URL (a migrated test database)");
// They write and delete rows: only ever on this computer's own database, whoever hosts the other.
if (!isLocalDatabase(process.env.DATABASE_URL)) {
  throw new Error("Refusing to run integration tests against a database on another computer");
}
process.env.ORDER_LINK_SECRET ??= "integration-test-only-secret-0123456789abcdef";

// Next's cache APIs only work inside a Next render; here the functions simply run uncached.
vi.mock("next/cache", () => ({
  cacheTag: () => {},
  cacheLife: () => {},
  updateTag: () => {},
  revalidateTag: () => {},
}));
