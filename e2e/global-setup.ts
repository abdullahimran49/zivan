import { execSync } from "node:child_process";

/**
 * Resets the demo catalog (stock, holds, prices) before every run, so checkout tests that buy
 * pieces never run a test database out of stock. The seed refuses to touch Neon.
 */
export default function globalSetup() {
  execSync("npx prisma db seed", { stdio: "inherit" });
}
