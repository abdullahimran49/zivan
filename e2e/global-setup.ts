import { execSync } from "node:child_process";
import { randomBytes } from "node:crypto";

/**
 * Resets the demo catalog (stock, holds, prices) before every run, so checkout tests that buy
 * pieces never run a test database out of stock. The seed refuses to touch Neon.
 *
 * Also makes one Owner per browser project with a fresh random password and no 2FA, so the staff
 * tests can walk through first sign-in. The password reaches the tests through process.env.
 */
export default function globalSetup() {
  execSync("npx prisma db seed", { stdio: "inherit" });
  const password = randomBytes(18).toString("base64url");
  process.env.E2E_STAFF_PASSWORD = password;
  for (const project of ["mobile", "desktop"]) {
    execSync("npx tsx scripts/staff-owner.ts", {
      stdio: "inherit",
      env: { ...process.env, STAFF_OWNER_EMAIL: `e2e-${project}@zivan.test`, STAFF_OWNER_NAME: `E2E ${project}`, STAFF_OWNER_PASSWORD: password },
    });
  }
}
